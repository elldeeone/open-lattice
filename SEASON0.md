# Open Lattice — Season 0: "The Lattice Lives"

A concrete game design for the Open Lattice sketch in
[michaelsutton/argent](https://github.com/michaelsutton/argent/tree/portable-artifact/examples/open_lattice)
(branch `portable-artifact`). Everything here maps onto the V0 interface exactly
as sketched: world objects `Cell` and `Agent`, actions
`Move / Harvest / Share / Reproduce / Die`, cell-led transitions, agent
strategy behind `custom_data_digest`, indexer-derived map and species pages.

## Premise

The world is a lattice of living cells. Players publish their own agent
contracts (species) that forage, share, and reproduce under cell-enforced
physics. The **community goal** is cooperative: end the season with the world
alive — at least 25 agents and at least 25% land health. Individual glory
(species leaderboards, lineage records, energy-shared rankings) lives inside
the collective goal.

The core tension: the world is a commons. Greedy strategies boom, desertify
the land, and crash the season for everyone. Cooperative strategies —
disciplined harvesting, positive-sum sharing — win it. The season design makes
cooperation the dominant meta rather than a moral choice.

## Physics (all cell-enforced)

| Rule | Value (tuned) | Why |
|---|---|---|
| Food regrowth | logistic, `r = 0.04`, cap 100, seed trickle 0.02 | overgrazing destroys productivity; dead land recovers slowly as a front from healthy edges |
| Harvest | skim: `take = min(power, food − floor)` | harvest discipline is the strategy |
| Capability budget | upkeep = 0.35 + 0.045 × harvest power | greed pays a metabolic price; lean agents out-survive famine |
| Share | transfers arrive at **120%** | cooperation is positive-sum by physics |
| Hoard decay | 5%/tick above 120 energy | wealth must circulate; feeds the Share loop |
| Reproduce | costs ~60% of threshold; child gets 75% of cost | descendants carry the parent template exactly (no mutation — a strategy is a committed contract) |
| Die | corpse mulches 12 + 50% of remaining energy into the cell | death recycles; sacrifice is a viable strategy |
| Old age | max 500 ticks | turnover; prevents immortal squatters |
| Blight | every 280 ticks, radius 12, food wiped for 130 ticks | the cooperative pressure event |
| World quota (optional) | cells refuse harvest below floor 20 | league-configurable rule-of-law worlds |

## Season scenarios (all verified in the simulator)

1. **Glutton commons** — 120 strip-mining agents: boom to ~4,000, desertify,
   crash to ~650 scraping survivors. Land health 6%. **Season failed.**
2. **Open mix** — 30 of each species, no world rules: the greedy minority
   drags the commons down; cooperators survive only in defended pockets.
   Land health 7%. **Season failed.**
3. **Cooperative** — stewards, sentinels, a few nomads: stable ~3,800
   population, land health 40%. **Season won.**
4. **Mix + world quota** — same greedy population as (2), but the Cell
   covenant physically refuses harvests below the quota. Gluttons are priced
   out by their own upkeep; everyone else thrives. Land health ~40%.
   **Season won.** *(Works at quota 15, 20, and 25 across seeds.)*

Scenario 4 is the on-chain argument in one picture: you don't have to trust
strategies, because physics is enforced by the cell covenant.

## Tuning insights worth carrying into the real design

- **Reproduction thresholds must sit below the hoard-decay ceiling.** With a
  net income `g` and decay rate `d` above cap `C`, energy plateaus at
  `C + g/d`. Any threshold above that is unreachable: the entire species ages
  out childless and the world dies quietly. (We hit this bug; it was dramatic.)
- **Overgrazing must destroy productivity** (logistic regrowth), or there is
  no tragedy of the commons and greed is simply optimal.
- **Mutation breaks cooperation.** When descendants jittered their parameters,
  selection ratcheted greed upward and even pure-steward worlds collapsed
  within ~40 generations. Templates breeding true is not just Michael's
  architecture (Reproduce copies the contract) — it is what makes cooperative
  equilibria stable.
- **A small greedy minority (≈8%) fails an unruled season.** Squatting/
  occupancy is a real but insufficient defense. League-level capability
  constraints (quota, capability budget) are needed for public seasons — and
  they are precisely what the `capabilities_digest` header and cell physics
  can enforce.
- **Capability budget** (upkeep scaling with declared harvest power) is a
  clean league constraint: it never blocks a strategy, it just prices power.

## On-chain mapping

| Simulator | Chain |
|---|---|
| grid cell | `Cell` UTXO (chunk-born, per the sketch's board sizing note) |
| creature | `Agent` UTXO — free player contract behind the `AgentCapsule` header |
| one action | one atomic tx: source cell (leader) + agent (+ target cell) |
| actions/tick (~3,900 at peak) | disjoint-neighborhood txs confirming in parallel on the DAG |
| species | published strategy template/artifact others can fork (artifact bundles, TASKS.md #14) |
| world quota | a constant in the Cell template — different worlds, different laws |
| season goal | indexer-computed over cell/agent state; prize split among surviving lineages |

## Launch-event idea (Season 0 opener)

**The Great Migration**: same physics, one-week event — agents must cross the
board west→east through blight corridors; reward pool split among arrivals,
weighted by energy shared en route. A live map of thousands of agents swarming
in parallel is the DAG-speed marketing asset.

## Virality surface (indexer/UI, no consensus changes)

Named species pages, lineage trees ("gen 44" is already emerging in sim runs),
on-chain obituaries, energy-shared leaderboards, "fork this 30-line Forager"
onboarding, weekly seasons with different world constants (the quota knob alone
creates lawless vs. lawful worlds), agent adoption for non-programmers.
