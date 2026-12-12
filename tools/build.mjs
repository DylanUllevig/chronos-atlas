// Rebuilds index.html from tools/template.html + tools/hexdata.json + tools/events.js,
// then stamps sw.js with a content hash so installed copies pick up the new version.
import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'; import url from 'node:url';
const T = path.dirname(url.fileURLToPath(import.meta.url)), ROOT = path.join(T, '..');
const read = f => fs.readFileSync(path.join(T, f), 'utf8');
const html = read('template.html').replace('__HEX__', () => read('hexdata.json')).replace('__EVENTS__', () => read('events.js'));
fs.writeFileSync(path.join(ROOT, 'index.html'), html);
const assets = ['./', './index.html', './manifest.webmanifest',
  ...fs.readdirSync(path.join(ROOT, 'icons')).map(f => './icons/' + f),
  ...fs.readdirSync(path.join(ROOT, 'fonts')).filter(f => f.endsWith('.woff2')).map(f => './fonts/' + f)];
const ver = crypto.createHash('sha1').update(html).digest('hex').slice(0, 10);
let sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${ver}';`).replace(/const ASSETS = \[[\s\S]*?\];/, `const ASSETS = ${JSON.stringify(assets, null, 2)};`);
fs.writeFileSync(path.join(ROOT, 'sw.js'), sw);
console.log(`index.html ${(html.length / 1024).toFixed(0)} KB, sw version ${ver}`);
