// Builds hex-grid ownership data from historical-basemaps snapshots.
// Output: data.json with grid params, land hex list, polity table and per-snapshot owner arrays (gzipped+base64).
const fs = require('fs');
const zlib = require('zlib');
const topo = require('topojson-client');
// Needs a clone of https://github.com/aourednik/historical-basemaps next to this repo (or set HB_DIR).
const HB = (process.env.HB_DIR || __dirname + '/../../historical-basemaps') + '/geojson/';

const SNAPS = ['bc4000','bc3000','bc2000','bc1500','bc1000','bc700','bc500','bc400','bc323','bc300','bc200','bc100','bc1',
 '100','200','300','400','500','600','700','800','900','1000','1100','1200','1279','1300','1400','1492','1500','1530',
 '1600','1650','1700','1715','1783','1800','1815','1871','1878','1880','1900','1914','1920','1930','1938','1945','1960','1994','2000','2010'];
const snapYear = s => s.startsWith('bc') ? -parseInt(s.slice(2)) : parseInt(s);

// Name fixes (dataset typos / anachronisms), keyed globally or per snapshot
const FIX = { 'Zhoa':'Zhou', 'Cimerians':'Cimmerians', 'Byelarus':'Belarus', 'Plateau fichers and hunter gatherers':'Plateau fishers and hunter-gatherers',
  'Bosporian Kingdom':'Bosporan Kingdom', 'Castille':'Castile', 'Mamluke Sultanate':'Mamluk Sultanate', 'Gambia, The':'The Gambia',
  'Tanzania, United Republic of':'Tanzania', "Korea, Democratic People's Republic of":'North Korea', 'Korea, Republic of':'South Korea',
  'Manchu Empire':'Qing Empire', 'Ainus':'Ainu' };
const FIX_SNAP = { '2010': {'Zaire':'DR Congo'}, '2000': {'Zaire':'DR Congo'}, '1914': {'Qing Empire':'Republic of China'}, '1920': {'Qing Empire':'Republic of China'} };
const fixName = (n, s) => { n = (n||'').trim(); n = FIX[n] || n; if (FIX_SNAP[s] && FIX_SNAP[s][n]) n = FIX_SNAP[s][n]; return n; };

// Miller projection
const D2R = Math.PI/180;
const projY = lat => 1.25*Math.log(Math.tan(Math.PI/4 + 0.4*lat*D2R));
const invY = y => (2.5*Math.atan(Math.exp(0.8*y)) - 0.625*Math.PI)/D2R;
const COLS = 450, W = 2*Math.PI/COLS, R = W/Math.sqrt(3), RH = 1.5*R;
const YTOP = projY(83), YBOT = projY(-57);
const ROWS = Math.floor((YTOP-YBOT)/RH)+1;
const center = (c,r) => [ -Math.PI + W*(c+0.5+((r&1)?0.5:0)), YTOP - r*RH ];
const hexLonLat = (c,r) => { const [x,y]=center(c,r); let lon=x/D2R; if(lon>180) lon-=360; return [lon, invY(y)]; };
console.log('grid', COLS, ROWS, COLS*ROWS);

// geometry helpers
function ringContains(ring, x, y){ let ins=false; for(let i=0,j=ring.length-1;i<ring.length;j=i++){ const xi=ring[i][0],yi=ring[i][1],xj=ring[j][0],yj=ring[j][1];
  if(((yi>y)!==(yj>y)) && (x < (xj-xi)*(y-yi)/(yj-yi)+xi)) ins=!ins; } return ins; }
function polyContains(poly,x,y){ if(!ringContains(poly[0],x,y)) return false; for(let k=1;k<poly.length;k++) if(ringContains(poly[k],x,y)) return false; return true; }
function ringArea(r){ let a=0; for(let i=0,j=r.length-1;i<r.length;j=i++) a+=(r[j][0]+r[i][0])*(r[j][1]-r[i][1]); return Math.abs(a/2); }
function unwrapRing(r){ const o=[]; let off=0; for(let i=0;i<r.length;i++){ if(i>0){ const d=r[i][0]-r[i-1][0]; if(d>180) off-=360; else if(d<-180) off+=360; } o.push([r[i][0]+off,r[i][1]]); } return o; }
function polysOf0(g){ if(!g) return []; if(g.type==='Polygon') return [g.coordinates]; if(g.type==='MultiPolygon') return g.coordinates; return []; }
// returns polygons unwrapped across antimeridian, with shifted copies so every polygon is queryable in [-180,180]
function polysOf(g){ const out=[]; for(const p of polysOf0(g)){ if(!p[0]||p[0].length<4) continue; let maxLat=-90; for(const q of p[0]) if(q[1]>maxLat) maxLat=q[1]; if(maxLat<-60) continue;
  const u=p.map(unwrapRing); let a=1e9,c=-1e9; for(const q of u[0]){ if(q[0]<a)a=q[0]; if(q[0]>c)c=q[0]; }
  if(c-a>350) continue; // degenerate pole-wrapping ring
  out.push(u); if(c>180) out.push(u.map(r=>r.map(q=>[q[0]-360,q[1]]))); if(a<-180) out.push(u.map(r=>r.map(q=>[q[0]+360,q[1]]))); }
  return out; }
function bboxOf(poly){ let a=1e9,b=1e9,c=-1e9,d=-1e9; for(const p of poly[0]){ if(p[0]<a)a=p[0]; if(p[1]<b)b=p[1]; if(p[0]>c)c=p[0]; if(p[1]>d)d=p[1]; } return [a,b,c,d]; }
function centroid(ring){ let x=0,y=0; for(const p of ring){x+=p[0];y+=p[1];} return [x/ring.length,y/ring.length]; }

// spatial bucket index (5 deg)
function buildIndex(items){ const idx=new Map(); for(const it of items){ const [a,b,c,d]=it.bb; for(let i=Math.floor(a/5);i<=Math.floor(c/5);i++) for(let j=Math.floor(b/5);j<=Math.floor(d/5);j++){ const k=i*1000+j; if(!idx.has(k)) idx.set(k,[]); idx.get(k).push(it);} } return idx; }
function query(idx, lon, lat){ return idx.get(Math.floor(lon/5)*1000+Math.floor(lat/5)) || []; }

// nearest hex to lon/lat
function nearestHex(lon,lat){ const y=projY(Math.max(-56.9,Math.min(82.9,lat))); const r=Math.round((YTOP-y)/RH); const x=lon*D2R; let best=-1,bd=1e9;
  for(let rr=r-1;rr<=r+1;rr++){ if(rr<0||rr>=ROWS) continue; const cc=Math.floor((x+Math.PI)/W - ((rr&1)?0.5:0));
    for(let c2=cc-1;c2<=cc+1;c2++){ const c=(c2+COLS)%COLS; const [hx,hy]=center(c,rr); let dx=Math.abs(hx-x); if(dx>Math.PI) dx=2*Math.PI-dx; const d=dx*dx+(hy-y)**2; if(d<bd){bd=d;best=rr*COLS+c;} } }
  return best; }

// --- land mask
const landT = JSON.parse(fs.readFileSync(require.resolve('world-atlas/land-50m.json')));
const land = topo.feature(landT, landT.objects.land);
const landPolys = []; for (const f of (land.features||[land])) for (const p of polysOf(f.geometry)) landPolys.push({poly:p, bb:bboxOf(p)});
const landIdx = buildIndex(landPolys);
const isLand = new Uint8Array(COLS*ROWS);
for(let r=0;r<ROWS;r++) for(let c=0;c<COLS;c++){ const [lon,lat]=hexLonLat(c,r); for(const it of query(landIdx,lon,lat)){ if(lon<it.bb[0]||lon>it.bb[2]||lat<it.bb[1]||lat>it.bb[3]) continue; if(polyContains(it.poly,lon,lat)){ isLand[r*COLS+c]=1; break; } } }
// islands with no hex: mark nearest hex
let islandAdds=0;
for(const it of landPolys){ const a=ringArea(it.poly[0]); if(a<0.05) continue; const [a1,b1,c1,d1]=it.bb; let has=false;
  // quick check: any land hex center inside bbox that is inside this poly
  const cen=centroid(it.poly[0]); const h=nearestHex(cen[0],cen[1]); if(h>=0 && !isLand[h]){ // only add if poly sizable relative to hex
    isLand[h]=1; islandAdds++; } }
const landList=[]; for(let i=0;i<isLand.length;i++) if(isLand[i]) landList.push(i);
const landPos=new Int32Array(COLS*ROWS).fill(-1); landList.forEach((h,i)=>landPos[h]=i);
console.log('land hexes', landList.length, 'island adds', islandAdds);

// neighbors (pointy-top, odd rows shifted right)
function neighbors(h){ const r=Math.floor(h/COLS), c=h%COLS, odd=r&1; const out=[];
  const d = odd ? [[1,0],[-1,0],[0,-1],[1,-1],[0,1],[1,1]] : [[1,0],[-1,0],[-1,-1],[0,-1],[-1,1],[0,1]];
  for(const [dc,dr] of d){ const rr=r+dr; if(rr<0||rr>=ROWS) continue; out.push(rr*COLS+((c+dc+COLS)%COLS)); } return out; }

// --- polity table
const CULTURE_RE = /hunter|gatherer|cultures?\b|farmers|nomads|peoples|pastoral|fishers|tribes|aboriginal|complex\b|focus\b|neolithic|foraging|herders|chiefdoms|Austronesians|Bantu|Khoisan|Semites|Dravidians|Polynesians|Papuans|Berbers|Celts|Arabs$|Touareg|Sámi|Saami|Thule|Dorset|Inuit|Siberians|Athabas|Slavs|Germanic|Finno|Turkic|Mongol tribes|Scythians|Sarmatians|Iranian|Illyrians|Thrac|Vedic|Proto/i;
const polities=[{n:'',k:0}]; const pid=new Map([['',0]]);
const getPid=n=>{ if(!pid.has(n)){ pid.set(n,polities.length); polities.push({n, k: CULTURE_RE.test(n)?1:0}); } return pid.get(n); };

const snaps=[];
for(const s of SNAPS){
  const d=JSON.parse(fs.readFileSync(HB+'world_'+s+'.geojson'));
  const items=[]; const subj={};
  for(const f of d.features){ const n=fixName(f.properties.NAME,s); if(!n) continue; const id=getPid(n);
    const so=fixName(f.properties.SUBJECTO||'',s); if(so && so!==n) subj[id]=getPid(so);
    for(const p of polysOf(f.geometry)){ if(!p[0]||p[0].length<4) continue; items.push({poly:p,bb:bboxOf(p),id,area:ringArea(p[0])}); } }
  const idx=buildIndex(items);
  const own=new Uint16Array(landList.length);
  const counts=new Map();
  for(let i=0;i<landList.length;i++){ const h=landList[i]; const [lon,lat]=hexLonLat(h%COLS,Math.floor(h/COLS)); let best=null;
    for(const it of query(idx,lon,lat)){ if(lon<it.bb[0]||lon>it.bb[2]||lat<it.bb[1]||lat>it.bb[3]) continue; if((!best||it.area<best.area) && polyContains(it.poly,lon,lat)) best=it; }
    if(best){ own[i]=best.id; counts.set(best.id,(counts.get(best.id)||0)+1);} }
  // coastline fill
  const own2=own.slice(); for(let i=0;i<landList.length;i++){ if(own[i]) continue; const m=new Map(); for(const nb of neighbors(landList[i])){ const p=landPos[nb]; if(p>=0&&own[p]) m.set(own[p],(m.get(own[p])||0)+1); } for(const [k,v] of m) if(v>=3){ own2[i]=k; break; } }
  // tiny polities with zero hexes: claim centroid hex (states only)
  const byId=new Map(); for(const it of items){ if(!byId.has(it.id)||byId.get(it.id).area<it.area) byId.set(it.id,it); }
  let claimed=0; for(const [id,it] of byId){ if(counts.get(id)) continue; if(polities[id].k===1) continue; const cen=centroid(it.poly[0]); const h=nearestHex(cen[0],cen[1]); const p=landPos[h]; if(p>=0){ own2[p]=id; claimed++; } }
  snaps.push({s, y:snapYear(s), own:own2, subj});
  console.log(s, items.length, 'claimed', claimed);
}

// pack: concat Uint16 arrays, gzip, base64
const all=new Uint16Array(landList.length*snaps.length); snaps.forEach((sn,i)=>all.set(sn.own,i*landList.length));
const ownB64=zlib.gzipSync(Buffer.from(all.buffer),{level:9}).toString('base64');
// land list as delta-encoded varints-ish: store as Uint32 gz
const bits=new Uint8Array(Math.ceil(COLS*ROWS/8)); for(const h of landList) bits[h>>3]|=1<<(h&7); const landB64=zlib.gzipSync(Buffer.from(bits.buffer),{level:9}).toString('base64');
const out={ grid:{COLS,ROWS,W,R,RH,YTOP,YBOT}, snaps:snaps.map(s=>({s:s.s,y:s.y,subj:s.subj})), polities:polities.map(p=>[p.n,p.k]), land:landB64, own:ownB64 };
fs.writeFileSync(__dirname+'/hexdata.json', JSON.stringify(out));
console.log('polities', polities.length, 'own b64 KB', (ownB64.length/1024).toFixed(0), 'land KB', (landB64.length/1024).toFixed(0));
