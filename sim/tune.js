// Headless economy tuning harness. Runs the three demo scenarios across seeds
// and prints survival outcomes. Thesis to verify before shipping the UI:
//   1. "Gluttons only"  -> boom, then collapse (extinct or failed season)
//   2. "Mixed community" -> survives the season through sharing
//   3. "Stewards only"   -> survives comfortably
const L = require('./core.js');

const SCENARIOS = {
  gluttons: [{ species: 0, count: 120 }],
  mixed: [
    { species: 0, count: 30 },
    { species: 1, count: 30 },
    { species: 2, count: 30 },
    { species: 3, count: 30 },
  ],
  stewards: [{ species: 1, count: 120 }],
};

const overrides = process.argv[2] ? JSON.parse(process.argv[2]) : {};
const seeds = [7, 42, 1337];

for (const [name, mix] of Object.entries(SCENARIOS)) {
  for (const seed of seeds) {
    const w = L.createWorld({ seed, mix, config: overrides });
    let peak = 0;
    while (!w.ended) {
      L.step(w);
      const s = L.summarize(w);
      if (s.population > peak) peak = s.population;
    }
    const s = L.summarize(w);
    console.log(
      `${name.padEnd(9)} seed=${String(seed).padEnd(5)} peak=${String(peak).padEnd(4)} ` +
      `end@${String(s.tick).padEnd(5)} pop=${String(s.population).padEnd(4)} ` +
      `pops=[${s.popBySpecies}] shares=${s.sharesTotal} gens=[${s.maxGenBySpecies}] :: ${s.endReason}`
    );
  }
}
