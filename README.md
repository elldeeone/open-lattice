# Open Lattice — Season 0 design & simulator

**Live demo: https://elldeeone.github.io/open-lattice/**

Game-design workbench for **Open Lattice**, the cooperative on-chain game
sketched in [michaelsutton/argent](https://github.com/michaelsutton/argent)
(`examples/open_lattice`, branch `portable-artifact`). This repo is
deliberately separate from the argent compiler work — it covers game design,
economy tuning, and UI only.

## Contents

- `SEASON0.md` — the Season 0 game design: physics constants, scenarios,
  tuning insights, on-chain mapping.
- `sim/core.js` — the simulation core. Faithful to the V0 interface
  (`Cell`/`Agent`, `Move/Harvest/Share/Reproduce/Die`). Runs in node and the
  browser unchanged.
- `sim/tune.js` — headless tuning harness: `node sim/tune.js` runs the
  benchmark scenarios across seeds and prints season outcomes.
- `sim/ui-meta.html` + `sim/ui-body.html` + `sim/ui-tail.html` — UI shell
  around the core.
- `sim/build.sh` — assembles both deliverables from the same parts:
  `index.html` (standalone page, served by GitHub Pages) and
  `sim/index.html` (artifact format).

## Status

- Economy tuned so the four demo scenarios land distinctly (greed fails the
  season, cooperation wins it, world-quota physics rescues a greedy world).
- Next: on-chain phase against a TN10 node once argent's open-agent
  compiler tasks (TASKS.md #13–22) land.
