// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// The sector itself is 4800x3600 world units, explored through a camera that follows the ship.

export const FIELD = { width: 1280, height: 720 };

/** The sector the SS Kestrel explores, in world units. */
export const WORLD = { width: 4800, height: 3600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  radius: 14,
  /** Radians per second the ship can turn. */
  turnRate: 4.0,
  /** Thrust acceleration, px/s^2. */
  thrust: 260,
  /** Braking deceleration, px/s^2. */
  brake: 380,
  maxSpeed: 460,
  fuelMax: 100,
  hullMax: 100,
  /** Fuel burned per second at full thrust. */
  fuelDrain: 2.2,
};

export const SCAN = {
  /** Scan pulse reach from the ship's centre, in px (plus a body's own radius). */
  range: 260,
  cooldown: 1.5,
  /** How long the pulse ring takes to expand, in seconds. */
  pulseTime: 0.7,
};

export const MINE = {
  range: 90,
  cooldown: 0.5,
};

export const STATION = {
  name: 'Waypoint Alpha',
  x: 620,
  y: 1800,
  radius: 46,
  /** Inside this distance the station refuels and repairs the ship. */
  serviceRadius: 170,
  /** Inside this distance, slow enough, the ship counts as docked. */
  dockRadius: 130,
  dockSpeed: 80,
  refuelRate: 40,
  repairRate: 25,
};

/** Crystals needed to finish the mission. */
export const CRYSTALS_NEEDED = 10;

export const PLANETS = [
  { id: 'ember', name: 'Ember', type: 'lava world', radius: 70, data: 300,
    find: 'rivers of molten rock under a burning sky', base: '#c33d12', dark: '#5e1503', light: '#ff8a3d', glow: '#ff5a1f' },
  { id: 'glacies', name: 'Glacies', type: 'ice world', radius: 78, data: 250,
    find: 'frozen seas and slow methane glaciers', base: '#bcd9e8', dark: '#5d7f96', light: '#f4fbff', glow: '#9fd4ff' },
  { id: 'verdania', name: 'Verdania', type: 'jungle world', radius: 85, data: 350,
    find: 'spore forests singing in the canopy', base: '#2f8f4e', dark: '#123f22', light: '#7ed491', glow: '#4ade80' },
  { id: 'dune', name: 'Dune', type: 'desert world', radius: 72, data: 200,
    find: 'buried ruins beneath endless amber dunes', base: '#d99a3d', dark: '#7a4d14', light: '#ffd98a', glow: '#ffb84d' },
  { id: 'abyssal', name: 'Abyssal', type: 'ocean world', radius: 90, data: 300,
    find: 'a world-ocean hiding deep thermal vents', base: '#1d4e9e', dark: '#0a2450', light: '#5aa2ff', glow: '#3d7bff' },
  { id: 'halcyon', name: 'Halcyon', type: 'ringed gas giant', radius: 110, data: 400,
    find: 'storm bands wider than continents', base: '#7a5fc0', dark: '#3a2a6e', light: '#c9b3ff', glow: '#a78bfa' },
];

/** Anomaly sites: original names, seeded positions, surveyed with a scan pulse. */
export const ANOMALIES = [
  { id: 'derelict', name: 'Derelict Waystation K-9', desc: 'a dead station, lights still blinking', data: 120 },
  { id: 'monolith', name: 'The Silent Monolith', desc: 'a black slab that hums when scanned', data: 150 },
  { id: 'wreck', name: 'Wreck of the Meridian', desc: 'a freighter split clean in two', data: 90 },
  { id: 'comet', name: 'Comet Ilya-3', desc: 'a dirty snowball shedding bright dust', data: 60 },
  { id: 'beacon', name: 'Void Choir Beacon', desc: 'a signal that sounds like singing', data: 140 },
  { id: 'drone', name: 'Abandoned Survey Drone', desc: 'still logging, two centuries on', data: 80 },
  { id: 'array', name: 'Frozen Signal Array', desc: 'dishes aimed at nothing we know', data: 100 },
  { id: 'hollow', name: 'The Hollow Asteroid', desc: 'something carved it out from inside', data: 110 },
];

/** Asteroid belts: two, each with rock and mineable crystal asteroids. */
export const BELTS = { count: 2, rocks: 14, crystals: 7, inner: 300, outer: 480 };

/** How many particles and floating labels can exist at once; pools are allocated once. */
export const POOL_PARTICLES = 240;
export const POOL_LABELS = 12;

/** How many discovery-log entries the panel shows. */
export const LOG_VISIBLE = 8;

export const PALETTE = {
  backdrop: '#04050d',
  spaceTop: '#0a0d24',
  spaceBottom: '#03040a',
  panel: 'rgba(8, 12, 28, 0.88)',
  panelBorder: 'rgba(120, 160, 255, 0.35)',
  text: '#e8eefc',
  muted: '#9aa8c7',
  accent: '#ffd166',
  cyan: '#6ee7ff',
  green: '#7dffa8',
  red: '#ff6b6b',
  fuel: '#ffb454',
  hull: '#6ee7ff',
  crystal: '#c084fc',
  data: '#7dd3fc',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'starward-survey.best';

/** Rank cut-offs on the final score (DATA + crystals + time bonus). */
export const RANKS = [
  { min: 2400, name: 'STAR CARTOGRAPHER' },
  { min: 1600, name: 'VETERAN SURVEYOR' },
  { min: 0, name: 'ROOKIE SCOUT' },
];
