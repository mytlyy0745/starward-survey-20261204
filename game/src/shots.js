// The screenshot scenes behind ?shot=start|play|survey|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by the world's own
// autopilot (the same pilot the headless tests use), so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { autopilot, EVENT_OVER, EVENT_WIN } from './world.js';
import { SCREEN_COMPLETE, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const SAMPLE = STEP;

/** Step the world with the autopilot until `stop` says so, or the time limit is hit. */
function flyUntil(world, stop, maxSeconds) {
  const maxSteps = Math.floor(maxSeconds / SAMPLE);
  let events = 0;
  let steps = 0;
  for (; steps < maxSteps; steps += 1) {
    const e = world.step(SAMPLE, autopilot(world.state), false);
    events |= e;
    if (stop(world.state, e)) break;
    if (world.state.over) break;
  }
  return { events, steps };
}

function clamp01(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle01(a) {
  const TAU = Math.PI * 2;
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

/**
 * Fly to a fixed point with a minimal steer/thrust/brake controller and no scan or
 * mine, so nothing new is surveyed or collected on the way. Used only to frame the
 * cover shot: the HUD and log stay exactly what the flight so far produced.
 */
function flyToWaypoint(world, target, maxSeconds) {
  const maxSteps = Math.floor(maxSeconds / SAMPLE);
  for (let i = 0; i < maxSteps; i += 1) {
    const s = world.state;
    const ship = s.ship;
    const dx = target.x - ship.x;
    const dy = target.y - ship.y;
    const d = Math.hypot(dx, dy);
    if (d < 45) break;
    const want = Math.atan2(dy, dx);
    const diff = wrapAngle01(want - ship.angle);
    const speed = Math.hypot(ship.vx, ship.vy);
    const fwd = ship.vx * Math.cos(want) + ship.vy * Math.sin(want);
    const cap = clamp01(d * 0.5, 25, 200);
    const ctl = { rot: clamp01(diff * 2.4, -1, 1), thrust: false, brake: false, scan: false, mine: false };
    if (speed > cap + 20) ctl.brake = true;
    else if (Math.abs(diff) < 0.55 && fwd < cap) ctl.thrust = true;
    world.step(SAMPLE, ctl, false);
    if (world.state.over) break;
  }
}

/**
 * Set `world` to the named scene (start, play, survey or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'survey' && name !== 'end') {
    // Title: the ship drifts near Waypoint Alpha while the sector lives behind it.
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { rot: 0, thrust: false, brake: false, scan: false, mine: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }

  if (name === 'play') {
    // Mid-flight: survey two planets on the way, so the log already has entries.
    flyUntil(world, (s) => s.planets.filter((p) => p.surveyed).length >= 2, 90);
    // Cover framing: fly on to a waypoint just past Halcyon, so the ringed giant sits
    // whole in frame with the ship flying close beside it and the nearby belt in view.
    // The leg scans and mines nothing, so the HUD/log stay what the surveys produced.
    const halcyon = world.state.planets.find((p) => p.id === 'halcyon');
    if (halcyon) flyToWaypoint(world, { x: halcyon.x + 250, y: halcyon.y + 95 }, 20);
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }

  if (name === 'survey') {
    // Close-up: survey two planets, mine a crystal at a belt, then scan a third planet
    // and freeze the frame with the pulse ring still expanding.
    flyUntil(world, (s) => s.planets.filter((p) => p.surveyed).length >= 2, 120);
    flyUntil(world, (s) => s.crystals >= 1, 120);
    const scanned = flyUntil(world, (s, e) => (e & EVENT_WIN) !== 0 || s.planets.filter((p) => p.surveyed).length >= 3, 120);
    if (world.state.over) return { screen: SCREEN_COMPLETE, best: world.state.score };
    // Let the scan pulse bloom for a few frames so the ring reads in the still.
    for (let i = 0; i < 18; i += 1) world.step(STEP, autopilot(world.state), false);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }

  // End: fly the whole mission — survey, mine, dock — and show the complete screen.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const r = flyUntil(world, (s, e) => (e & EVENT_WIN) !== 0, 600);
    if ((r.events & EVENT_WIN) !== 0) return { screen: SCREEN_COMPLETE, best: world.state.score };
    if (world.state.over) world.reset();
    else break;
  }
  return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
