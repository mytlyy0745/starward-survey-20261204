# best-space-exploration-game-20261204-1200

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/mytlyy0745/starward-survey-20261204/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/mytlyy0745/starward-survey-20261204/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**Starward Survey** — pilot the survey vessel SS Kestrel across the uncharted Vela Reach: survey six worlds, mine crystals, log every discovery, and dock home.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser and press Space (or click) to launch.

## How to play

- **W / ↑** — thrust. **A/D or ←/→** — turn. **S / ↓** — brake.
- **Click anywhere** — set a nav target; the Kestrel autopilots there until you steer by hand.
- **Space** — fire a scan pulse (range ~260). A pulse that reaches a planet or anomaly site surveys it and banks DATA.
- **E** — mine a void crystal when you are close to a glowing crystal asteroid.
- **P** — pause, **M** — mute, **R** — restart.

The sector holds six worlds — lava Ember, ice Glacies, jungle Verdania, desert Dune, ocean Abyssal and ringed gas giant Halcyon — plus two asteroid belts and eight anomaly sites, from the Derelict Waystation K-9 to the Silent Monolith. Fuel burns on thrust and refills at Waypoint Alpha (and slowly, skimming Glacies); hull takes hits from asteroid strikes and hard planet grazes, and the station repairs it. Every find goes into the discovery log on the right of the screen.

## The mission

Survey all six planets, mine 10 void crystals, then dock at Waypoint Alpha. Finish and you are ranked: **STAR CARTOGRAPHER** (2400+ points), **VETERAN SURVEYOR** (1600+), or **ROOKIE SCOUT**. Run out of hull and the Kestrel is wrecked; run dry on fuel far from home and you are stranded.

## Scoring

- **Planets** — 150–400 DATA each by world (Halcyon pays most).
- **Anomalies** — 50–150 DATA each.
- **Crystals** — 25 points each on top of the mission requirement.
- **Time bonus** — up to 600 for a fast finish (600 seconds minus your mission time).

A clean run clears 2400; the ceiling is around 3200.

Screenshots in `screenshots/` are real renders of the game itself, staged deterministically with `?shot=start|play|survey|end&seed=7` (see `shots.json`). `main.ts` hands the game in: it copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the kit's vendored library. The sector is seeded (`?seed=N`, default 7) and the simulation is deterministic for a given seed and inputs.

---

<sub>Entered on [make.fun](https://make.fun/?ref=89k0z65b&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
