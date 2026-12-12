# Chronos Atlas

An interactive atlas of world history drawn as a hex-tile strategy-game map. You can scrub or play
a timeline from 4000 BCE to today and watch real historical borders shift. Cities, battles, wars,
discoveries and disasters appear where and when they happened.

Live: https://dylanullevig.github.io/chronos-atlas/

It's an installable web app (PWA). Once you've installed it, it works offline, and quiz scores and
discovered events stay in the browser on your device. There are no accounts, no API keys and no
server.

## Install it like a program (about 1 minute)

1. Open the live URL above in **Edge or Chrome** on your laptop.
2. Click the **Install** icon at the right end of the address bar. In Edge it's under
   ... → Apps → *Install this site as an app*.
3. It now has its own window, a Start menu entry and a taskbar icon, and it opens with no internet.
   You can uninstall it from the app's ... menu.

On an iPhone, open the URL in Safari, then go to Share → *Add to Home Screen*.

## What's in it

| Part | What it does |
| --- | --- |
| Map | About 36,000 land hexes coloured by who held them, with inset border bands, realm names sized to their territory, terrain shading, coastal shallows and city banners |
| Timeline | 4000 BCE to 2025, with era bands, a tick for every event and a diamond for every border map. Play at 1–8× speed, step ±10 years or jump from event to event |
| Chronicle | Events around the current year, cities being founded, and the eras you've visited |
| Conflicts | Wars underway in the current year, nearby battles and shifts in power |
| Realm | Click any territory to see its overlord, share of mapped land, rank by size, first appearance, greatest extent, and a chart of its territory across all 51 border maps |
| Quiz | Guess the year of an event. Scoring is scaled to how precisely that era is dated |
| Codex | Counts the events you've discovered (the count is saved in your browser) |

Keyboard: Space plays and pauses. ← and → move 10 years, or 100 with Shift.

## Data sources

- **Borders**: [historical-basemaps](https://github.com/aourednik/historical-basemaps) by
  André Ourednik and contributors (GPL-3.0). It has 51 snapshots from 4000 BCE to 2010, projected
  onto a Miller-projection hex grid by `tools/hexbuild.js`.
- **Land mask**: Natural Earth 1:50m via [world-atlas](https://github.com/topojson/world-atlas).
- **Events and cities**: 467 events and 187 cities, hand-curated in `tools/events.js`. Dates are
  marked approximate where scholars disagree.
- **Fonts**: Cinzel and Inter (SIL OFL), self-hosted in `fonts/`.

## Limits worth knowing

- **Borders only change at the 51 snapshot years.** Between them the map holds the previous one,
  and the corner display always names which map you're looking at. The biggest gap is 1815 to
  1871.
- **The source border data has known errors.** Obvious ones are patched in `hexbuild.js`. Others
  remain, for example the Satavahana kingdom still appears in 400 CE, and Gaul is left blank around
  100 BCE.
- **The events are a curated selection, not every battle or city.**
- **Single device.** The Codex count and quiz scores live in that browser profile.

## Development

There's no bundler. The page is one HTML file with the data embedded.

- Edit events or cities in `tools/events.js`, or the UI in `tools/template.html`, then run
  `node tools/build.mjs`. That rebuilds `index.html` and stamps `sw.js`, so installed copies pick
  up the update.
- To regenerate the border hexes, clone
  `https://github.com/aourednik/historical-basemaps` next to this repo, run `npm i` in `tools/`,
  then run `node tools/hexbuild.js` and `node tools/build.mjs`. The output goes to
  `tools/hexdata.json`.
- To preview locally, run `npx http-server -c-1 .` (the service worker needs http, not `file://`).

## License

GPL-3.0, because the border data is derived from GPL-3.0 historical-basemaps. Fonts are under the
SIL OFL (see `fonts/`).
