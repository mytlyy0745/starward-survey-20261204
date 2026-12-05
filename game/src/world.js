// The game's rules and state, with no drawing and no browser in it: the survey vessel
// SS Kestrel, its inertia physics, the six planets, two asteroid belts, eight anomaly sites,
// scanning, mining, fuel and hull, the discovery log, and the win/lose conditions. step()
// advances one fixed step and returns what happened as bit flags, so the caller can react
// without the world knowing about screens or sound. Nothing here allocates after createWorld
// returns, and the simulation is deterministic given the seed and the inputs: no Math.random,
// no Date.now anywhere in this file.
import {
  ANOMALIES, BELTS, CRYSTALS_NEEDED, LOG_VISIBLE, MINE, PLANETS, POOL_LABELS,
  POOL_PARTICLES, RANKS, SCAN, SHIP, STATION, WORLD,
} from './config.js';
import { createRandom } from './random.js';

export const EVENT_SCAN = 1;
export const EVENT_SURVEY = 2;
export const EVENT_MINE = 4;
export const EVENT_HIT = 8;
export const EVENT_WIN = 16;
export const EVENT_OVER = 32;

const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Mission clock, "T+MM:SS". */
export function missionTime(elapsed) {
  const total = Math.floor(elapsed);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `T+${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function createWorld(seed) {
  const state = {
    seed,
    ship: { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false },
    fuel: SHIP.fuelMax,
    hull: SHIP.hullMax,
    crystals: 0,
    data: 0,
    score: 0,
    elapsed: 0,
    scanCooldown: 0,
    mineCooldown: 0,
    invulnerable: 0,
    scanPulse: null,
    navTarget: null,
    docked: false,
    over: false,
    won: false,
    overReason: '',
    rank: '',
    planets: [],
    anomalies: [],
    asteroids: [],
    belts: [],
    stars: [],
    nebulae: [],
    log: [],
    particles: [],
    labels: [],
  };

  for (let i = 0; i < POOL_PARTICLES; i += 1) {
    state.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff' });
  }
  for (let i = 0; i < POOL_LABELS; i += 1) {
    state.labels.push({ active: false, x: 0, y: 0, text: '', life: 0, color: '#ffffff' });
  }

  function addLog(text) {
    state.log.push({ t: state.elapsed, text });
    if (state.log.length > 48) state.log.shift();
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    for (let i = 0; i < state.particles.length; i += 1) {
      const p = state.particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = life; p.maxLife = life; p.size = size; p.color = color;
      return;
    }
  }

  function burst(x, y, count, speed, life, size, color, random) {
    for (let i = 0; i < count; i += 1) {
      const a = random() * TAU;
      const s = speed * (0.3 + random() * 0.7);
      spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, life * (0.6 + random() * 0.6), size, color);
    }
  }

  function addLabel(x, y, text, color) {
    for (let i = 0; i < state.labels.length; i += 1) {
      const label = state.labels[i];
      if (label.active) continue;
      label.active = true;
      label.x = x; label.y = y; label.text = text; label.life = 1.6; label.color = color;
      return;
    }
  }

  function reset() {
    const random = createRandom(seed);
    const ship = state.ship;
    ship.x = STATION.x + 90;
    ship.y = STATION.y - 40;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.thrusting = false;
    state.fuel = SHIP.fuelMax;
    state.hull = SHIP.hullMax;
    state.crystals = 0;
    state.data = 0;
    state.score = 0;
    state.elapsed = 0;
    state.scanCooldown = 0;
    state.mineCooldown = 0;
    state.invulnerable = 0;
    state.scanPulse = null;
    state.navTarget = null;
    state.docked = false;
    state.over = false;
    state.won = false;
    state.overReason = '';
    state.rank = '';
    state.log.length = 0;
    for (const p of state.particles) p.active = false;
    for (const label of state.labels) label.active = false;

    // Planets: seeded positions, at least 700 apart and 520 from the station.
    state.planets.length = 0;
    for (const def of PLANETS) {
      let x = 0;
      let y = 0;
      for (let attempt = 0; attempt < 300; attempt += 1) {
        x = 320 + random() * (WORLD.width - 640);
        y = 320 + random() * (WORLD.height - 640);
        let ok = dist(x, y, STATION.x, STATION.y) > 520 + def.radius;
        for (const other of state.planets) {
          if (dist(x, y, other.x, other.y) < 700 + def.radius + other.radius * 0.4) { ok = false; break; }
        }
        if (ok) break;
      }
      const jitter = Math.round((random() - 0.5) * 50);
      const craters = [];
      const craterCount = 5 + Math.floor(random() * 5);
      for (let i = 0; i < craterCount; i += 1) {
        const a = random() * TAU;
        const r = random() * 0.62;
        craters.push({ dx: Math.cos(a) * r, dy: Math.sin(a) * r, r: 0.06 + random() * 0.12 });
      }
      const bands = [];
      if (def.id === 'halcyon' || def.id === 'ember' || def.id === 'dune') {
        const bandCount = 4 + Math.floor(random() * 3);
        for (let i = 0; i < bandCount; i += 1) bands.push({ y: -0.7 + (i / (bandCount - 1)) * 1.4, w: 0.05 + random() * 0.09 });
      }
      state.planets.push({
        ...def, x, y, dataValue: def.data + jitter, surveyed: false, craters, bands,
        spin: random() * TAU, spinRate: (random() - 0.5) * 0.05,
      });
    }

    // Anomaly sites: seeded, kept clear of planets and the station.
    state.anomalies.length = 0;
    for (const def of ANOMALIES) {
      let x = 0;
      let y = 0;
      for (let attempt = 0; attempt < 300; attempt += 1) {
        x = 260 + random() * (WORLD.width - 520);
        y = 260 + random() * (WORLD.height - 520);
        let ok = dist(x, y, STATION.x, STATION.y) > 420;
        for (const p of state.planets) {
          if (dist(x, y, p.x, p.y) < p.radius + 320) { ok = false; break; }
        }
        for (const a of state.anomalies) {
          if (dist(x, y, a.x, a.y) < 480) { ok = false; break; }
        }
        if (ok) break;
      }
      state.anomalies.push({ ...def, x, y, dataValue: def.data, found: false, phase: random() * TAU });
    }

    // Two asteroid belts, centred near Verdania and Dune so mining happens within sight of a world.
    state.asteroids.length = 0;
    state.belts.length = 0;
    const anchors = [state.planets[2], state.planets[3]];
    for (let b = 0; b < BELTS.count; b += 1) {
      const anchor = anchors[b];
      const a = random() * TAU;
      const cx = clamp(anchor.x + Math.cos(a) * 520, 500, WORLD.width - 500);
      const cy = clamp(anchor.y + Math.sin(a) * 520, 500, WORLD.height - 500);
      state.belts.push({ x: cx, y: cy });
      for (let i = 0; i < BELTS.rocks + BELTS.crystals; i += 1) {
        const crystal = i >= BELTS.rocks;
        const aa = random() * TAU;
        const rr = BELTS.inner + random() * (BELTS.outer - BELTS.inner);
        const verts = [];
        const n = 7 + Math.floor(random() * 4);
        for (let v = 0; v < n; v += 1) verts.push(0.72 + random() * 0.5);
        state.asteroids.push({
          x: cx + Math.cos(aa) * rr, y: cy + Math.sin(aa) * rr,
          vx: (random() - 0.5) * 10, vy: (random() - 0.5) * 10,
          radius: crystal ? 13 + random() * 7 : 12 + random() * 14,
          verts, rot: random() * TAU, spin: (random() - 0.5) * 0.4,
          crystal, depleted: false,
        });
      }
    }

    // Parallax starfield, three depths, and the nebula blobs.
    state.stars.length = 0;
    const starCounts = [520, 380, 260];
    for (let layer = 0; layer < 3; layer += 1) {
      const count = starCounts[layer];
      for (let i = 0; i < count; i += 1) {
        state.stars.push({
          x: random() * WORLD.width, y: random() * WORLD.height,
          layer, size: layer === 0 ? 1 : layer === 1 ? 1.6 : 2.4,
          phase: random() * TAU,
          color: random() < 0.72 ? '#ffffff' : random() < 0.5 ? '#bcd6ff' : '#ffe6b8',
        });
      }
    }
    state.nebulae.length = 0;
    const nebulaColors = ['107, 79, 161', '42, 127, 127', '179, 97, 42', '60, 90, 180'];
    for (let i = 0; i < 14; i += 1) {
      state.nebulae.push({
        x: random() * WORLD.width, y: random() * WORLD.height,
        radius: 420 + random() * 620,
        color: nebulaColors[i % nebulaColors.length],
        alpha: 0.16 + random() * 0.14,
      });
    }

    addLog('Departed Waypoint Alpha — survey the Vela Reach.');
  }

  function surveyedCount() {
    let n = 0;
    for (const p of state.planets) if (p.surveyed) n += 1;
    return n;
  }

  function score() {
    const timeBonus = state.won ? Math.max(0, 600 - Math.floor(state.elapsed)) : 0;
    return state.data + state.crystals * 25 + timeBonus;
  }

  function rankFor(finalScore) {
    for (const r of RANKS) if (finalScore >= r.min) return r.name;
    return RANKS[RANKS.length - 1].name;
  }

  function doScan(random) {
    if (state.scanCooldown > 0 || state.over) return 0;
    state.scanCooldown = SCAN.cooldown;
    state.scanPulse = { r: 0, max: SCAN.range };
    let events = EVENT_SCAN;
    const ship = state.ship;
    for (const p of state.planets) {
      if (p.surveyed) continue;
      if (dist(ship.x, ship.y, p.x, p.y) <= SCAN.range + p.radius) {
        p.surveyed = true;
        state.data += p.dataValue;
        addLog(`Surveyed ${p.name}: ${p.find}, +${p.dataValue} DATA`);
        addLabel(p.x, p.y - p.radius - 18, `+${p.dataValue} DATA`, '#7dd3fc');
        burst(p.x, p.y, 10, 60, 0.8, 2, '#7dd3fc', random);
        events |= EVENT_SURVEY;
      }
    }
    for (const a of state.anomalies) {
      if (a.found) continue;
      if (dist(ship.x, ship.y, a.x, a.y) <= SCAN.range + 40) {
        a.found = true;
        state.data += a.dataValue;
        addLog(`Found ${a.name}: ${a.desc}, +${a.dataValue} DATA`);
        addLabel(a.x, a.y - 26, `+${a.dataValue} DATA`, '#7dd3fc');
        burst(a.x, a.y, 10, 60, 0.8, 2, '#7dd3fc', random);
        events |= EVENT_SURVEY;
      }
    }
    return events;
  }

  function doMine(random) {
    if (state.mineCooldown > 0 || state.over) return 0;
    const ship = state.ship;
    for (const a of state.asteroids) {
      if (!a.crystal || a.depleted) continue;
      if (dist(ship.x, ship.y, a.x, a.y) <= MINE.range + a.radius) {
        a.depleted = true;
        state.mineCooldown = MINE.cooldown;
        state.crystals += 1;
        addLog(`Mined a void crystal (${state.crystals}/${CRYSTALS_NEEDED})`);
        addLabel(a.x, a.y - a.radius - 14, '+1 CRYSTAL', '#c084fc');
        burst(a.x, a.y, 16, 90, 0.9, 2.5, '#c084fc', random);
        return EVENT_MINE;
      }
    }
    return 0;
  }

  /**
   * One fixed step. `ctl` is { rot (-1..1), thrust, brake, scan, mine }.
   * With `harmless` set (the title screen's backdrop) nothing scores, nothing breaks,
   * and the ship simply drifts near the station.
   */
  function step(dt, ctl, harmless) {
    if (state.over) return 0;
    const random = createRandom((state.seed ^ Math.floor(state.elapsed * 60) ^ 0x9e3779b9) >>> 0);
    let events = 0;
    state.elapsed += dt;
    const ship = state.ship;

    if (state.scanCooldown > 0) state.scanCooldown -= dt;
    if (state.mineCooldown > 0) state.mineCooldown -= dt;
    if (state.invulnerable > 0) state.invulnerable -= dt;
    if (state.scanPulse) {
      state.scanPulse.r += (SCAN.range / SCAN.pulseTime) * dt;
      if (state.scanPulse.r >= SCAN.range) state.scanPulse = null;
    }

    // Steering and thrust.
    ship.angle += ctl.rot * SHIP.turnRate * dt;
    ship.thrusting = false;
    if (ctl.thrust && state.fuel > 0) {
      ship.vx += Math.cos(ship.angle) * SHIP.thrust * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrust * dt;
      state.fuel = Math.max(0, state.fuel - SHIP.fuelDrain * dt);
      ship.thrusting = true;
      if (!harmless) {
        const bx = ship.x - Math.cos(ship.angle) * 16;
        const by = ship.y - Math.sin(ship.angle) * 16;
        spawnParticle(bx, by, -Math.cos(ship.angle) * 120 + (random() - 0.5) * 40,
          -Math.sin(ship.angle) * 120 + (random() - 0.5) * 40, 0.4, 2.5, '#ffb454');
      }
    }
    if (ctl.brake) {
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > 0) {
        const cut = Math.min(speed, SHIP.brake * dt);
        ship.vx -= (ship.vx / speed) * cut;
        ship.vy -= (ship.vy / speed) * cut;
      }
    }
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < 20) { ship.x = 20; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > WORLD.width - 20) { ship.x = WORLD.width - 20; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 20) { ship.y = 20; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > WORLD.height - 20) { ship.y = WORLD.height - 20; ship.vy = -Math.abs(ship.vy) * 0.5; }

    // Station service: refuel and repair, and docking.
    const dStation = dist(ship.x, ship.y, STATION.x, STATION.y);
    if (dStation < STATION.serviceRadius) {
      state.fuel = Math.min(SHIP.fuelMax, state.fuel + STATION.refuelRate * dt);
      state.hull = Math.min(SHIP.hullMax, state.hull + STATION.repairRate * dt);
    }
    state.docked = dStation < STATION.dockRadius && Math.hypot(ship.vx, ship.vy) < STATION.dockSpeed;

    // Glacies scoops a little fuel when the ship skims its atmosphere.
    const glacies = state.planets.find((p) => p.id === 'glacies');
    if (glacies && dist(ship.x, ship.y, glacies.x, glacies.y) < glacies.radius + 60) {
      state.fuel = Math.min(SHIP.fuelMax, state.fuel + 5 * dt);
    }

    if (!harmless) {
      if (ctl.scan) events |= doScan(random);
      if (ctl.mine) events |= doMine(random);

      // Planet surfaces: bounce off, hard hits hurt.
      for (const p of state.planets) {
        const d = dist(ship.x, ship.y, p.x, p.y);
        const min = p.radius + SHIP.radius;
        if (d < min && d > 0) {
          const nx = (ship.x - p.x) / d;
          const ny = (ship.y - p.y) / d;
          ship.x = p.x + nx * min;
          ship.y = p.y + ny * min;
          const into = ship.vx * nx + ship.vy * ny;
          if (into < 0) {
            ship.vx -= 1.6 * into * nx;
            ship.vy -= 1.6 * into * ny;
            if (-into > 180 && state.invulnerable <= 0) {
              state.hull -= 6;
              state.invulnerable = 1.5;
              burst(ship.x, ship.y, 12, 110, 0.7, 2.5, '#ff6b6b', random);
              addLog(`Grazed ${p.name} — hull down to ${Math.max(0, Math.round(state.hull))}`);
              events |= EVENT_HIT;
            }
          }
        }
      }

      // Asteroids: drift, spin, collide.
      for (const a of state.asteroids) {
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.rot += a.spin * dt;
        if (a.x < 30) { a.x = 30; a.vx = Math.abs(a.vx); }
        if (a.x > WORLD.width - 30) { a.x = WORLD.width - 30; a.vx = -Math.abs(a.vx); }
        if (a.y < 30) { a.y = 30; a.vy = Math.abs(a.vy); }
        if (a.y > WORLD.height - 30) { a.y = WORLD.height - 30; a.vy = -Math.abs(a.vy); }
        const d = dist(ship.x, ship.y, a.x, a.y);
        const min = a.radius + SHIP.radius;
        if (d < min && d > 0) {
          const nx = (ship.x - a.x) / d;
          const ny = (ship.y - a.y) / d;
          ship.x = a.x + nx * min;
          ship.y = a.y + ny * min;
          const into = ship.vx * nx + ship.vy * ny;
          if (into < 0) {
            ship.vx -= 1.5 * into * nx;
            ship.vy -= 1.5 * into * ny;
          }
          if (!a.crystal && -into > 170 && state.invulnerable <= 0) {
            state.hull -= 12;
            state.invulnerable = 1.5;
            burst(ship.x, ship.y, 14, 130, 0.8, 2.5, '#ff6b6b', random);
            addLog(`Asteroid strike — hull down to ${Math.max(0, Math.round(state.hull))}`);
            events |= EVENT_HIT;
          }
        }
      }
    } else {
      for (const a of state.asteroids) {
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.rot += a.spin * dt;
      }
    }

    // Planet spin for the renderer.
    for (const p of state.planets) p.spin += p.spinRate * dt;

    // Particles and floating labels age out.
    for (const p of state.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const label of state.labels) {
      if (!label.active) continue;
      label.life -= dt;
      label.y -= 22 * dt;
      if (label.life <= 0) label.active = false;
    }

    state.score = score();

    if (!harmless) {
      if (surveyedCount() === PLANETS.length && state.crystals >= CRYSTALS_NEEDED && state.docked) {
        state.won = true;
        state.over = true;
        state.score = score();
        state.rank = rankFor(state.score);
        addLog(`Docked at Waypoint Alpha — mission complete, ${state.rank}.`);
        events |= EVENT_WIN | EVENT_OVER;
        return events;
      }
      if (state.hull <= 0) {
        state.hull = 0;
        state.over = true;
        state.overReason = 'wrecked';
        burst(ship.x, ship.y, 30, 160, 1.2, 3, '#ff6b6b', random);
        events |= EVENT_OVER;
      } else if (state.fuel <= 0 && dStation > 300) {
        state.fuel = 0;
        state.over = true;
        state.overReason = 'stranded';
        events |= EVENT_OVER;
      }
    }
    return events;
  }

  reset();
  return { state, reset, step, surveyedCount, missionTime: () => missionTime(state.elapsed) };
}

/**
 * The autopilot: a pure function of the state that flies the real rules — steer toward the
 * next objective, thrust in short burns and coast, brake on approach, scan when a body is in
 * range, mine when a crystal is close, and head home to refuel when the tank runs low.
 * The screenshot scenes and the headless tests both steer with this.
 */
export function autopilot(state) {
  const ctl = { rot: 0, thrust: false, brake: false, scan: false, mine: false };
  const ship = state.ship;
  const speed = Math.hypot(ship.vx, ship.vy);
  const dStation = dist(ship.x, ship.y, STATION.x, STATION.y);

  const allSurveyed = state.planets.every((p) => p.surveyed);
  let target = null;
  let targetKind = '';
  if (allSurveyed && state.crystals >= CRYSTALS_NEEDED) {
    target = { x: STATION.x, y: STATION.y };
    targetKind = 'station';
  } else if (state.fuel < 45 && dStation > STATION.serviceRadius) {
    target = { x: STATION.x, y: STATION.y };
    targetKind = 'station';
  } else if (!allSurveyed) {
    let best = null;
    let bestD = Infinity;
    for (const p of state.planets) {
      if (p.surveyed) continue;
      const d = dist(ship.x, ship.y, p.x, p.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    target = best;
    targetKind = 'planet';
  } else {
    let best = null;
    let bestD = Infinity;
    for (const a of state.asteroids) {
      if (!a.crystal || a.depleted) continue;
      const d = dist(ship.x, ship.y, a.x, a.y);
      if (d < bestD) { bestD = d; best = a; }
    }
    target = best;
    targetKind = 'crystal';
  }
  if (!target) return ctl;

  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const d = Math.hypot(dx, dy);
  // Steer clear of rocks straight ahead: if a rock lies close in front of the ship and
  // between it and the target, aim around it (skipped when already close to the target,
  // so a crystal can still be mined).
  let aimX = target.x;
  let aimY = target.y;
  if (d > 250 && speed > 60) {
    const hx = ship.vx / speed;
    const hy = ship.vy / speed;
    for (const a of state.asteroids) {
      if (a.crystal) continue;
      const ddx = a.x - ship.x;
      const ddy = a.y - ship.y;
      const dd = Math.hypot(ddx, ddy);
      if (dd > 260 || dd === 0) continue;
      const ahead = (ddx * hx + ddy * hy) / dd;
      const towardTarget = (ddx * dx + ddy * dy) / (dd * d);
      if (ahead > 0.5 && towardTarget > 0.3) {
        // Push the aim point sideways, away from the rock.
        const side = (ddx * hy - ddy * hx) >= 0 ? 1 : -1;
        aimX += -hy * side * 320;
        aimY += hx * side * 320;
      }
    }
  }
  const want = Math.atan2(aimY - ship.y, aimX - ship.x);
  const diff = wrapAngle(want - ship.angle);
  ctl.rot = clamp(diff * 2.4, -1, 1);

  // Speed control on the velocity component toward the target (not total speed): thrust
  // only bends the velocity toward the aim, so coasting at cruise costs no fuel. Approach
  // caps keep the ship slow near planets and inside the belts, where hard hits live.
  // Bending a fast velocity with thrust is expensive; braking is free, so when the
  // velocity points far away from the target, kill it first and re-accelerate after.
  // Docking is the exception: it needs TOTAL speed under STATION.dockSpeed, and a ship
  // in a near-circular orbit around the station has almost no radial velocity, so the
  // forward-component brake above never engages and the ship circles just above dock
  // speed (the old thrust gate `d > 70` also stalls at the orbit's edge). So close to
  // the station, brake on total speed as well; the normal thrust logic is left alone
  // so the ship keeps spiralling in instead of stalling in a speed-cap dead band.
  const fwd = ship.vx * Math.cos(want) + ship.vy * Math.sin(want);
  const stopDist = (fwd * fwd) / (2 * SHIP.brake);
  let cruise = 420;
  if (targetKind === 'crystal' && d < 420) cruise = 140;
  if (targetKind === 'planet' && d < target.radius + 420) cruise = 200;
  if (targetKind === 'station' && d < 220) cruise = clamp(d * 0.5, 20, 120);
  const arrive = targetKind === 'planet' ? target.radius + SCAN.range * 0.55 : targetKind === 'station' ? 0 : 40;
  const needStop = d - arrive;
  const aligned = Math.abs(diff) < 0.55;
  const velAngle = speed > 30 ? Math.atan2(ship.vy, ship.vx) : ship.angle;
  const velDiff = wrapAngle(want - velAngle);
  const dockBrake = targetKind === 'station' && d < STATION.dockRadius + 90 && speed > STATION.dockSpeed - 10;
  if (speed > 90 && Math.abs(velDiff) > 1.0) {
    ctl.brake = true;
  } else {
    if (aligned && fwd < cruise && needStop > stopDist + 20 && d > 70 && !dockBrake) ctl.thrust = true;
    if (dockBrake || fwd > cruise + 40 || (needStop < stopDist && fwd > 40)) ctl.brake = true;
  }

  // Scan anything in range; mine a crystal when close enough.
  if (state.scanCooldown <= 0) {
    for (const p of state.planets) {
      if (!p.surveyed && dist(ship.x, ship.y, p.x, p.y) <= SCAN.range + p.radius) { ctl.scan = true; break; }
    }
    if (!ctl.scan) {
      for (const a of state.anomalies) {
        if (!a.found && dist(ship.x, ship.y, a.x, a.y) <= SCAN.range + 40) { ctl.scan = true; break; }
      }
    }
  }
  if (state.mineCooldown <= 0) {
    for (const a of state.asteroids) {
      if (a.crystal && !a.depleted && dist(ship.x, ship.y, a.x, a.y) <= MINE.range + a.radius) { ctl.mine = true; break; }
    }
  }
  return ctl;
}

export { LOG_VISIBLE };
