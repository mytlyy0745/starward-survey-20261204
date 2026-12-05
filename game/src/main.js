// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between five screens: title, play, paused, mission complete and
// game over. A mouse click sets a nav target and the ship autopilots there; any manual
// steering key cancels it.
//
// ?seed=N fixes the sector layout. ?shot=start|play|survey|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, STEP } from './config.js';
import { createWorld, autopilot, EVENT_HIT, EVENT_MINE, EVENT_OVER, EVENT_SCAN, EVENT_SURVEY, EVENT_WIN } from './world.js';
import {
  ACTION_CONFIRM, ACTION_MINE, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, ACTION_SCAN,
  createInput,
} from './input.js';
import { audio } from './audio.js';
import { createRenderer, SCREEN_COMPLETE, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let muted = false;
  let accumulator = 0;
  let last = performance.now();
  // One-shot presses read this frame, handed to the next fixed step (then cleared).
  let frameActions = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.init();
    announce('Playing. Survey six planets, mine ten crystals, dock home.');
  }

  function endGame(won) {
    screen = won ? SCREEN_COMPLETE : SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    if (won) {
      audio.win();
      announce(`Mission complete. Rank ${world.state.rank}. Score ${world.state.score}.`);
    } else {
      audio.lose();
      announce(`Game over. Score ${world.state.score}. Best ${best}.`);
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    frameActions |= actions;
    if (actions & ACTION_MUTE) {
      muted = !muted;
      audio.setMuted(muted);
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_COMPLETE || screen === SCREEN_OVER)) {
      startGame();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.thrust(false);
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (screen === SCREEN_PLAY) {
      const click = input.takeClick();
      if (click) {
        // screenToWorld takes device pixels; the click is in CSS pixels.
        const ratio = window.devicePixelRatio || 1;
        world.state.navTarget = renderer.screenToWorld(click.x * ratio, click.y * ratio);
      }
    } else {
      input.takeClick();
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { rot: 0, thrust: false, brake: false, scan: false, mine: false }, true);
      return;
    }
    const actions = frameActions;
    frameActions = 0;
    let ctl;
    if (input.manual()) {
      world.state.navTarget = null;
      ctl = {
        rot: input.rotate(),
        thrust: input.thrusting(),
        brake: input.braking(),
        scan: Boolean(actions & ACTION_SCAN),
        mine: Boolean(actions & ACTION_MINE),
      };
    } else if (world.state.navTarget) {
      ctl = autopilot(world.state);
      ctl.scan = ctl.scan || Boolean(actions & ACTION_SCAN);
      ctl.mine = ctl.mine || Boolean(actions & ACTION_MINE);
      const target = world.state.navTarget;
      const d = Math.hypot(target.x - world.state.ship.x, target.y - world.state.ship.y);
      if (d < 40) world.state.navTarget = null;
    } else {
      ctl = {
        rot: input.rotate(),
        thrust: input.thrusting(),
        brake: input.braking(),
        scan: Boolean(actions & ACTION_SCAN),
        mine: Boolean(actions & ACTION_MINE),
      };
    }
    const events = world.step(STEP, ctl, false);
    audio.thrust(ctl.thrust && world.state.ship.thrusting);
    if (events & EVENT_SCAN) audio.scan();
    if (events & EVENT_MINE) audio.pickup();
    if (events & EVENT_HIT) {
      audio.alarm();
      announce(`Hull ${Math.ceil(world.state.hull)}.`);
    }
    if (events & EVENT_SURVEY) announce(world.state.log[world.state.log.length - 1].text);
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_OVER) endGame(false);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.thrust(false);
      announce('Paused.');
    }
  });

  announce('Starward Survey. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
