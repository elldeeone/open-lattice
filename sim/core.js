// Open Lattice — Season 0 "The Lattice Lives" simulation core.
//
// Faithful to the V0 interface in michaelsutton/argent
// examples/open_lattice (branch portable-artifact):
//   world objects: Cell, Agent
//   actions: Move, Harvest, Share, Reproduce, Die
//   adjacency: dx+dy == 1 (Von Neumann), one action = one atomic local
//   transition touching source cell + agent (+ target cell / neighbor agent).
//
// Runs in node (economy tuning) and in the browser (map UI) unchanged.

const DEFAULTS = {
  width: 64,
  height: 64,

  // Cell physics — logistic regrowth: stripping a cell kills its productivity.
  foodCap: 100,
  foodRegenRate: 0.04,     // r in food += seed + r*food*(1 - food/cap)
  foodSeed: 0.02,          // trickle so dead land eventually recovers
  foodSpill: 0.06,         // regrowth front: depleted cells reseed from best neighbor
  initialFoodMin: 40,
  initialFoodMax: 80,
  // World-enforced quota: cells refuse to be harvested below this level.
  // 0 = pure commons (strategies self-police). This is covenant physics —
  // the Cell contract enforces it, no strategy can cheat it.
  worldHarvestFloor: 0,

  // Agent physics — capability budget: harvest power is a declared capability
  // in the agent's header, and upkeep scales with it. Greed pays a metabolic
  // price; lean agents out-survive famine.
  upkeepBase: 0.35,
  upkeepPerPower: 0.045,   // upkeep = base + perPower * harvestPower
  moveCost: 1,
  energyCap: 200,
  hoardCap: 120,           // energy above this decays (hoarding is lossy)
  hoardDecay: 0.05,        // fraction of excess lost per tick
  shareAmount: 10,
  shareBonus: 1.2,         // transfers arrive at 120% — cooperation is positive-sum
  shareTriggerSurplus: 90, // only share when own energy above this
  shareTriggerNeedy: 45,   // neighbor counts as needy below this
  reproEfficiency: 0.75,   // child energy = reproCost * efficiency
  maxAge: 500,
  deathMulch: 12,          // flat food deposited on death
  deathRecycle: 0.5,       // plus fraction of remaining energy as food

  // Blight (the cooperative pressure)
  blightPeriod: 280,
  blightRadius: 12,
  blightDuration: 130,

  seasonLength: 3000,
  seasonMinPopulation: 25,
  seasonMinLandHealth: 0.25, // avg cell food / cap required for a "thriving" season
};

// harvestPower is the declared capability (max energy taken per Harvest).
// Upkeep scales with it, so a template's greed has a metabolic cost.
const SPECIES = [
  { id: 0, name: 'Glutton',  greed: 0.95, generosity: 0.00, wanderlust: 0.50, harvestPower: 10 },
  { id: 1, name: 'Steward',  greed: 0.25, generosity: 0.80, wanderlust: 0.30, harvestPower: 5 },
  { id: 2, name: 'Nomad',    greed: 0.55, generosity: 0.35, wanderlust: 0.90, harvestPower: 7 },
  { id: 3, name: 'Sentinel', greed: 0.15, generosity: 0.50, wanderlust: 0.05, harvestPower: 4 },
];

// Deterministic PRNG so demo runs are reproducible.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerp(a, b, t) { return a + (b - a) * t; }

// Strategy thresholds derived from capsule params.
// greed → how low an agent is willing to strip a cell, and how eagerly it breeds.
// Logistic regrowth peaks at cap/2, so a floor near 50 farms sustainably and a
// floor near 2 is pure overgrazing.
// Repro thresholds must stay below the hoard-decay ceiling (~cap + net/decay),
// or slow-earning strategies can never reach them and age out childless.
function harvestFloor(cfg, greed) { return lerp(50, 2, greed); }
function reproThreshold(cfg, greed) { return lerp(115, 85, greed); }

function createWorld(opts = {}) {
  const cfg = Object.assign({}, DEFAULTS, opts.config || {});
  const rng = mulberry32(opts.seed == null ? 1337 : opts.seed);
  const n = cfg.width * cfg.height;

  const world = {
    cfg,
    rng,
    tick: 0,
    nextAgentId: 1,
    food: new Float32Array(n),
    blightUntil: new Int32Array(n),   // tick until which the cell is blighted
    occupant: new Int32Array(n).fill(-1), // index into agents, -1 = empty
    agents: [],                        // live agents, compacted each tick
    events: [],                        // recent event log entries
    stats: {
      actionsThisTick: 0,
      births: 0,
      deaths: 0,
      sharesTotal: 0,
      energyShared: 0,
      maxGeneration: 1,
    },
    // history of {tick, popBySpecies[], biomass} — caller may downsample
    history: [],
    ended: false,
    endReason: null,
  };

  for (let i = 0; i < n; i++) {
    world.food[i] = lerp(cfg.initialFoodMin, cfg.initialFoodMax, rng());
  }

  const mix = opts.mix || SPECIES.map((s) => ({ species: s.id, count: 30 }));
  for (const m of mix) {
    for (let k = 0; k < m.count; k++) spawnRandom(world, m.species);
  }
  recordHistory(world);
  return world;
}

function idx(world, x, y) { return y * world.cfg.width + x; }

function spawnRandom(world, speciesId) {
  const { cfg, rng } = world;
  for (let tries = 0; tries < 200; tries++) {
    const x = Math.floor(rng() * cfg.width);
    const y = Math.floor(rng() * cfg.height);
    const i = idx(world, x, y);
    if (world.occupant[i] === -1) {
      const s = SPECIES[speciesId];
      addAgent(world, {
        x, y,
        species: speciesId,
        energy: 70,
        generation: 1,
        age: 0,
        greed: s.greed,
        generosity: s.generosity,
        wanderlust: s.wanderlust,
        harvestPower: s.harvestPower,
      });
      return true;
    }
  }
  return false;
}

function addAgent(world, a) {
  a.id = world.nextAgentId++;
  a.alive = true;
  world.agents.push(a);
  a.idx = world.agents.length - 1;
  world.occupant[idx(world, a.x, a.y)] = a.idx;
  return a;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function neighborsOf(world, x, y) {
  const out = [];
  for (const [dx, dy] of DIRS) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && nx < world.cfg.width && ny >= 0 && ny < world.cfg.height) {
      out.push([nx, ny]);
    }
  }
  return out;
}

function pushEvent(world, kind, text) {
  world.events.push({ tick: world.tick, kind, text });
  if (world.events.length > 60) world.events.splice(0, world.events.length - 60);
}

function killAgent(world, a, cause) {
  const { cfg } = world;
  const i = idx(world, a.x, a.y);
  a.alive = false;
  world.occupant[i] = -1;
  // Die recycles: corpse becomes cell food.
  const mulch = cfg.deathMulch + Math.max(0, a.energy) * cfg.deathRecycle;
  world.food[i] = Math.min(cfg.foodCap, world.food[i] + mulch);
  world.stats.deaths++;
  if (cause === 'starved' || cause === 'age') {
    // routine deaths are frequent; only log occasionally to keep the feed readable
    if (world.rng() < 0.08) {
      pushEvent(world, 'death', `${SPECIES[a.species].name} #${a.id} (gen ${a.generation}) ${cause === 'age' ? 'died of old age' : 'starved'}`);
    }
  }
}

// One agent's strategy decision given its local neighborhood.
// Returns an action object; the world applies physics.
function decide(world, a) {
  const { cfg, rng } = world;
  const here = idx(world, a.x, a.y);
  // Strategies perceive the effective floor: cells physically refuse harvests
  // below the world quota, so there is no point trying.
  const floor = Math.max(cfg.worldHarvestFloor, harvestFloor(cfg, a.greed));

  // Share: generous agents feed a needy neighbor from surplus.
  if (a.generosity > 0 && a.energy > cfg.shareTriggerSurplus) {
    if (rng() < a.generosity) {
      for (const [nx, ny] of neighborsOf(world, a.x, a.y)) {
        const oi = world.occupant[idx(world, nx, ny)];
        if (oi !== -1) {
          const other = world.agents[oi];
          if (other && other.alive && other.energy < cfg.shareTriggerNeedy) {
            return { type: 'share', target: other };
          }
        }
      }
    }
  }

  // Reproduce: enough energy and an empty adjacent cell.
  if (a.energy >= reproThreshold(cfg, a.greed)) {
    const empties = neighborsOf(world, a.x, a.y)
      .filter(([nx, ny]) => world.occupant[idx(world, nx, ny)] === -1);
    if (empties.length > 0) {
      return { type: 'reproduce', cell: empties[Math.floor(rng() * empties.length)] };
    }
  }

  // Harvest if the local cell still has food above this agent's floor.
  if (world.food[here] > floor + 0.5 && world.blightUntil[here] <= world.tick) {
    return { type: 'harvest' };
  }

  // Cell is below this agent's floor. Low-wanderlust agents hold their ground
  // and wait for regrowth (occupancy is how farmers defend a pasture); roamers
  // abandon it and look for greener cells.
  if (world.food[here] > 5 && rng() > a.wanderlust) {
    return { type: 'idle' };
  }

  // Otherwise move toward the best adjacent empty cell (or wander).
  const empties = neighborsOf(world, a.x, a.y)
    .filter(([nx, ny]) => world.occupant[idx(world, nx, ny)] === -1);
  if (empties.length > 0) {
    if (rng() < a.wanderlust * 0.4) {
      return { type: 'move', cell: empties[Math.floor(rng() * empties.length)] };
    }
    let best = empties[0], bestFood = -1;
    for (const c of empties) {
      const f = world.blightUntil[idx(world, c[0], c[1])] > world.tick ? 0 : world.food[idx(world, c[0], c[1])];
      if (f > bestFood) { bestFood = f; best = c; }
    }
    return { type: 'move', cell: best };
  }

  // Boxed in: scrape whatever remains.
  if (world.food[here] > 0 && world.blightUntil[here] <= world.tick) {
    return { type: 'harvest' };
  }
  return { type: 'idle' };
}

function applyAction(world, a, action) {
  const { cfg, rng } = world;
  const here = idx(world, a.x, a.y);
  switch (action.type) {
    case 'harvest': {
      // Skim down to this strategy's floor, never below: harvest discipline
      // is the strategy, the floor is where it stops grazing. The world quota
      // (cell-enforced physics) binds regardless of strategy.
      const floor = Math.max(cfg.worldHarvestFloor, harvestFloor(cfg, a.greed));
      const take = Math.max(0, Math.min(a.harvestPower, world.food[here] - floor));
      world.food[here] -= take;
      a.energy = Math.min(cfg.energyCap, a.energy + take);
      return take > 0;
    }
    case 'move': {
      const [nx, ny] = action.cell;
      const ni = idx(world, nx, ny);
      if (world.occupant[ni] !== -1) return false; // lost the race for the cell
      world.occupant[here] = -1;
      a.x = nx; a.y = ny;
      world.occupant[ni] = a.idx;
      a.energy -= cfg.moveCost;
      return true;
    }
    case 'share': {
      const other = action.target;
      if (!other.alive) return false;
      const amt = Math.min(cfg.shareAmount, a.energy - 1);
      if (amt <= 0) return false;
      a.energy -= amt;
      other.energy = Math.min(cfg.energyCap, other.energy + amt * cfg.shareBonus);
      world.stats.sharesTotal++;
      world.stats.energyShared += amt;
      a.shared = (a.shared || 0) + amt;
      return true;
    }
    case 'reproduce': {
      const [nx, ny] = action.cell;
      const ni = idx(world, nx, ny);
      if (world.occupant[ni] !== -1) return false;
      const cost = reproThreshold(cfg, a.greed) * 0.6;
      a.energy -= cost;
      // A descendant carries the parent's template exactly (per the sketch:
      // Reproduce spawns a copy of your contract). Strategy traits are the
      // player's fixed commitment, not a mutating genome.
      const child = addAgent(world, {
        x: nx, y: ny,
        species: a.species,
        energy: cost * cfg.reproEfficiency,
        generation: a.generation + 1,
        age: 0,
        greed: a.greed,
        generosity: a.generosity,
        wanderlust: a.wanderlust,
        harvestPower: a.harvestPower,
      });
      world.stats.births++;
      if (child.generation > world.stats.maxGeneration) {
        world.stats.maxGeneration = child.generation;
        pushEvent(world, 'gen', `${SPECIES[a.species].name} lineage reached generation ${child.generation}`);
      }
      return true;
    }
    default:
      return false;
  }
}

function step(world) {
  const { cfg, rng } = world;
  if (world.ended) return;
  world.tick++;
  world.stats.actionsThisTick = 0;

  // Blight event: a region's food is wiped and regrowth suppressed.
  if (world.tick % cfg.blightPeriod === 0) {
    const cx = Math.floor(rng() * cfg.width);
    const cy = Math.floor(rng() * cfg.height);
    for (let y = Math.max(0, cy - cfg.blightRadius); y <= Math.min(cfg.height - 1, cy + cfg.blightRadius); y++) {
      for (let x = Math.max(0, cx - cfg.blightRadius); x <= Math.min(cfg.width - 1, cx + cfg.blightRadius); x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy <= cfg.blightRadius * cfg.blightRadius) {
          const i = idx(world, x, y);
          world.food[i] = 0;
          world.blightUntil[i] = world.tick + cfg.blightDuration;
        }
      }
    }
    world.lastBlight = { x: cx, y: cy, tick: world.tick };
    pushEvent(world, 'blight', `Blight struck (${cx}, ${cy}) — radius ${cfg.blightRadius}`);
  }

  // Cell food regen (suppressed while blighted). Logistic: overgrazed land is
  // unproductive; depleted cells reseed slowly from their best neighbor so
  // recovery spreads as a front instead of popping up uniformly.
  const n = cfg.width * cfg.height;
  const W = cfg.width;
  for (let i = 0; i < n; i++) {
    if (world.blightUntil[i] > world.tick) continue;
    let f = world.food[i];
    if (f >= cfg.foodCap) continue;
    let growth = cfg.foodSeed + cfg.foodRegenRate * f * (1 - f / cfg.foodCap);
    if (f < 5) {
      const x = i % W, y = (i / W) | 0;
      let best = 0;
      if (x > 0 && world.food[i - 1] > best) best = world.food[i - 1];
      if (x < W - 1 && world.food[i + 1] > best) best = world.food[i + 1];
      if (y > 0 && world.food[i - W] > best) best = world.food[i - W];
      if (y < cfg.height - 1 && world.food[i + W] > best) best = world.food[i + W];
      growth += cfg.foodSpill * (best / cfg.foodCap);
    }
    world.food[i] = Math.min(cfg.foodCap, f + growth);
  }

  // Agents act in shuffled order (stand-in for DAG confirmation order).
  const order = world.agents.map((_, i) => i).filter((i) => world.agents[i].alive);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  for (const ai of order) {
    const a = world.agents[ai];
    if (!a.alive) continue;
    a.age++;
    a.energy -= cfg.upkeepBase + cfg.upkeepPerPower * a.harvestPower;
    if (a.energy > cfg.hoardCap) {
      a.energy -= (a.energy - cfg.hoardCap) * cfg.hoardDecay;
    }
    if (a.energy <= 0) { killAgent(world, a, 'starved'); continue; }
    if (a.age > cfg.maxAge) { killAgent(world, a, 'age'); continue; }

    const action = decide(world, a);
    if (applyAction(world, a, action)) world.stats.actionsThisTick++;
    if (a.alive && a.energy <= 0) killAgent(world, a, 'starved');
  }

  // Compact the agent array and rebuild occupancy indexes.
  if (world.stats.deaths > 0 && world.tick % 20 === 0) compact(world);

  recordHistory(world);

  const pop = world.agents.reduce((c, a) => c + (a.alive ? 1 : 0), 0);
  if (pop === 0) {
    world.ended = true;
    world.endReason = `world died at tick ${world.tick}`;
    pushEvent(world, 'end', `The lattice died at tick ${world.tick}`);
  } else if (world.tick >= cfg.seasonLength) {
    world.ended = true;
    const health = landHealth(world);
    const alive = pop >= cfg.seasonMinPopulation;
    const thriving = health >= cfg.seasonMinLandHealth;
    world.endReason = alive && thriving
      ? `season won — population ${pop}, land health ${(health * 100).toFixed(0)}%`
      : `season failed — population ${pop}, land health ${(health * 100).toFixed(0)}% (need ${cfg.seasonMinPopulation}+ agents and ${(cfg.seasonMinLandHealth * 100).toFixed(0)}%+ land)`;
    pushEvent(world, 'end', world.endReason);
  }
}

function landHealth(world) {
  let total = 0;
  for (let i = 0; i < world.food.length; i++) total += world.food[i];
  return total / (world.food.length * world.cfg.foodCap);
}

function compact(world) {
  world.agents = world.agents.filter((a) => a.alive);
  world.occupant.fill(-1);
  for (let i = 0; i < world.agents.length; i++) {
    const a = world.agents[i];
    a.idx = i;
    world.occupant[idx(world, a.x, a.y)] = i;
  }
}

function recordHistory(world) {
  if (world.tick % 10 !== 0 && world.tick !== 0) return;
  const popBySpecies = SPECIES.map(() => 0);
  let biomass = 0;
  for (const a of world.agents) {
    if (!a.alive) continue;
    popBySpecies[a.species]++;
    biomass += a.energy;
  }
  world.history.push({ tick: world.tick, popBySpecies, biomass: Math.round(biomass) });
}

function summarize(world) {
  const popBySpecies = SPECIES.map(() => 0);
  const sharedBySpecies = SPECIES.map(() => 0);
  const maxGenBySpecies = SPECIES.map(() => 0);
  let biomass = 0;
  for (const a of world.agents) {
    if (!a.alive) continue;
    popBySpecies[a.species]++;
    biomass += a.energy;
    sharedBySpecies[a.species] += a.shared || 0;
    if (a.generation > maxGenBySpecies[a.species]) maxGenBySpecies[a.species] = a.generation;
  }
  return {
    tick: world.tick,
    population: popBySpecies.reduce((a, b) => a + b, 0),
    popBySpecies,
    sharedBySpecies: sharedBySpecies.map(Math.round),
    maxGenBySpecies,
    biomass: Math.round(biomass),
    landHealth: landHealth(world),
    births: world.stats.births,
    deaths: world.stats.deaths,
    sharesTotal: world.stats.sharesTotal,
    ended: world.ended,
    endReason: world.endReason,
  };
}

const OpenLattice = { DEFAULTS, SPECIES, createWorld, step, summarize, landHealth, mulberry32 };

if (typeof module !== 'undefined' && module.exports) module.exports = OpenLattice;
if (typeof window !== 'undefined') window.OpenLattice = OpenLattice;
