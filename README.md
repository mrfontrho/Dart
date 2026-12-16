# Fill Rate

A mobile supply chain simulation game set at Arrow & Duet Cup Co., a fictional maker of party cups and foam containers. You run weekly planning for a cup plant and spend three actions a week on forecast, inventory, labor and logistics, price and resin sourcing. You are scored on fill rate, OTIF, inventory days, cost per case, operating profit and cash.

**Play:** https://mrfontrho.github.io/Dart/ (open on a phone and use "Add to Home Screen" to install it with the red cup icon).

Four scenarios: Back-to-basics, Fourth of July surge, Resin shock, and Line 2 keeps going down. Share a challenge code (for example `S4-4242`) so a friend gets the same demand and surprises.

## Layout
- `game/` — the web app (`index.html`, `engine.js` simulation, `ui.js`, `style.css`, manifest, icons, service worker). No build step.
- `game/cli.js` — command-line harness: `node game/cli.js new s4 4242`, then `levers`, `act '<json>'`, `preview`, `end`, `score`.
- `game/test/calibrate.js` — plays scripted strategies over 40 seeds and runs regression checks.
- `game/docs/` — playtest notes for rounds 1 and 2.
- `docs/game-plan.html` — the original plan and mock-ups.

Pushing to `main` deploys `game/` to GitHub Pages through `.github/workflows/pages.yml`.
