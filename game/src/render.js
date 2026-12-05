// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// logical field is scaled to fit the window and centred, the margin filled with deep space.
// A camera follows the ship across the 4800x3600 sector; the background is layered nebula
// and a three-depth parallax starfield, planets are shaded discs with surface detail, and
// the HUD (top bar, objectives, discovery log, minimap, hints) is drawn in screen space so
// it reads in a still frame.
import { CRYSTALS_NEEDED, FIELD, FONT, LOG_VISIBLE, PALETTE, PLANETS, STATION, WORLD } from './config.js';
import { missionTime } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_COMPLETE = 'complete';
export const SCREEN_OVER = 'over';

const TAU = Math.PI * 2;
const PARALLAX = [0.22, 0.5, 0.85];
const LOG_X = FIELD.width - 316;
const LOG_W = 292;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapText(context, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function font(size, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function panel(x, y, w, h) {
    roundRect(x, y, w, h, 10);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.stroke();
  }

  function bar(x, y, w, h, frac, color, label, valueText) {
    roundRect(x, y, w, h, 4);
    context.fillStyle = 'rgba(255,255,255,0.12)';
    context.fill();
    if (frac > 0) {
      roundRect(x, y, Math.max(4, w * clamp(frac, 0, 1)), h, 4);
      context.fillStyle = color;
      context.fill();
    }
    context.textBaseline = 'middle';
    text(label, x + 8, y + h / 2 + 1, 13, '#ffffff', 'left', '700');
    // Dark outline keeps the value readable where it sits on the bright fill.
    context.font = font(13, '700');
    context.textAlign = 'right';
    context.lineWidth = 3;
    context.strokeStyle = 'rgba(4, 6, 16, 0.8)';
    context.strokeText(valueText, x + w - 8, y + h / 2 + 1);
    text(valueText, x + w - 8, y + h / 2 + 1, 13, '#ffffff', 'right', '700');
    context.textBaseline = 'alphabetic';
  }

  function updateCamera(state, screen) {
    const ship = state.ship;
    let tx;
    let ty;
    if (screen === SCREEN_TITLE || screen === SCREEN_COMPLETE) {
      // Station and ship sit low on the screen, clear of the centred panel.
      tx = STATION.x - 420;
      ty = STATION.y - 600;
    } else {
      tx = ship.x - FIELD.width / 2;
      ty = ship.y - FIELD.height / 2;
    }
    camera.x = clamp(tx, 0, WORLD.width - FIELD.width);
    camera.y = clamp(ty, 0, WORLD.height - FIELD.height);
  }

  /** Device-pixel point on the canvas to world coordinates, for click-to-fly. */
  function screenToWorld(sx, sy) {
    return { x: (sx - view.x) / view.scale + camera.x, y: (sy - view.y) / view.scale + camera.y };
  }

  function drawBackground(state) {
    const g = context.createLinearGradient(0, 0, 0, FIELD.height);
    g.addColorStop(0, PALETTE.spaceTop);
    g.addColorStop(1, PALETTE.spaceBottom);
    context.fillStyle = g;
    context.fillRect(0, 0, FIELD.width, FIELD.height);

    // Nebula: seeded radial glows, drawn in world space at low parallax.
    for (const n of state.nebulae) {
      const nx = n.x - camera.x * 0.55;
      const ny = n.y - camera.y * 0.55;
      if (nx < -n.radius || nx > FIELD.width + n.radius || ny < -n.radius || ny > FIELD.height + n.radius) continue;
      const rg = context.createRadialGradient(nx, ny, 0, nx, ny, n.radius);
      rg.addColorStop(0, `rgba(${n.color}, ${n.alpha})`);
      rg.addColorStop(1, `rgba(${n.color}, 0)`);
      context.fillStyle = rg;
      context.fillRect(nx - n.radius, ny - n.radius, n.radius * 2, n.radius * 2);
    }

    // Parallax starfield, three depths, gentle twinkle.
    for (const s of state.stars) {
      const p = PARALLAX[s.layer];
      const sx = (((s.x - camera.x * p) % WORLD.width) + WORLD.width) % WORLD.width;
      const sy = (((s.y - camera.y * p) % WORLD.height) + WORLD.height) % WORLD.height;
      if (sx > FIELD.width || sy > FIELD.height) continue;
      const tw = 0.55 + 0.45 * Math.sin(state.elapsed * 1.8 + s.phase);
      context.globalAlpha = tw * (0.5 + s.layer * 0.25);
      context.fillStyle = s.color;
      context.beginPath();
      context.arc(sx, sy, s.size, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawStation(state) {
    const x = STATION.x - camera.x;
    const y = STATION.y - camera.y;
    if (x < -160 || x > FIELD.width + 160 || y < -160 || y > FIELD.height + 160) return;
    // Service ring.
    context.strokeStyle = 'rgba(110, 231, 255, 0.18)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(x, y, STATION.serviceRadius, 0, TAU);
    context.stroke();
    // Docking arms.
    context.strokeStyle = '#8fa3c8';
    context.lineWidth = 5;
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + 0.4;
      context.beginPath();
      context.moveTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18);
      context.lineTo(x + Math.cos(a) * 44, y + Math.sin(a) * 44);
      context.stroke();
    }
    // Hub.
    const g = context.createRadialGradient(x - 10, y - 12, 4, x, y, STATION.radius);
    g.addColorStop(0, '#dfe9ff');
    g.addColorStop(0.55, '#7d92b8');
    g.addColorStop(1, '#2c3a58');
    context.fillStyle = g;
    context.beginPath();
    context.arc(x, y, 26, 0, TAU);
    context.fill();
    context.strokeStyle = '#6ee7ff';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x, y, 26, 0, TAU);
    context.stroke();
    // Blinking beacon.
    const blink = 0.5 + 0.5 * Math.sin(state.elapsed * 3);
    context.fillStyle = `rgba(255, 209, 102, ${0.4 + blink * 0.6})`;
    context.beginPath();
    context.arc(x, y, 5, 0, TAU);
    context.fill();
    context.font = font(15, '700');
    context.fillStyle = '#cfe6ff';
    context.textAlign = 'center';
    context.fillText(STATION.name, x, y + 62);
  }

  function drawPlanet(p) {
    const x = p.x - camera.x;
    const y = p.y - camera.y;
    const r = p.radius;
    if (x < -r - 260 || x > FIELD.width + r + 260 || y < -r - 260 || y > FIELD.height + r + 260) return;
    // Atmosphere glow.
    const glow = context.createRadialGradient(x, y, r * 0.85, x, y, r * 1.45);
    glow.addColorStop(0, p.glow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = 0.35;
    context.fillStyle = glow;
    context.beginPath();
    context.arc(x, y, r * 1.45, 0, TAU);
    context.fill();
    context.globalAlpha = 1;
    // Shaded disc: light from the upper left.
    const g = context.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r * 1.05);
    g.addColorStop(0, p.light);
    g.addColorStop(0.45, p.base);
    g.addColorStop(1, p.dark);
    context.fillStyle = g;
    context.beginPath();
    context.arc(x, y, r, 0, TAU);
    context.fill();
    // Surface detail, clipped to the disc.
    context.save();
    context.beginPath();
    context.arc(x, y, r, 0, TAU);
    context.clip();
    context.rotate(p.spin * 0.1);
    for (const c of p.craters) {
      context.fillStyle = 'rgba(0,0,0,0.28)';
      context.beginPath();
      context.arc(x + c.dx * r, y + c.dy * r, c.r * r, 0, TAU);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.beginPath();
      context.arc(x + c.dx * r - c.r * r * 0.25, y + c.dy * r - c.r * r * 0.25, c.r * r * 0.6, 0, TAU);
      context.fill();
    }
    for (const b of p.bands) {
      context.fillStyle = 'rgba(255,255,255,0.10)';
      context.fillRect(x - r, y + b.y * r - (b.w * r) / 2, r * 2, b.w * r);
      context.fillStyle = 'rgba(0,0,0,0.12)';
      context.fillRect(x - r, y + b.y * r + (b.w * r) / 2, r * 2, b.w * r * 0.5);
    }
    // Night side shading.
    const shade = context.createLinearGradient(x - r, y - r, x + r, y + r);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.42)');
    context.fillStyle = shade;
    context.fillRect(x - r, y - r, r * 2, r * 2);
    context.restore();
    // Rings for Halcyon.
    if (p.id === 'halcyon') {
      context.save();
      context.translate(x, y);
      context.rotate(-0.42);
      context.strokeStyle = 'rgba(255, 215, 130, 0.75)';
      context.lineWidth = 10;
      context.beginPath();
      context.ellipse(0, 0, r * 1.75, r * 0.42, 0, 0, TAU);
      context.stroke();
      context.strokeStyle = 'rgba(201, 179, 255, 0.55)';
      context.lineWidth = 5;
      context.beginPath();
      context.ellipse(0, 0, r * 1.45, r * 0.34, 0, 0, TAU);
      context.stroke();
      context.restore();
    }
    // Rim light.
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(x, y, r, Math.PI * 0.9, Math.PI * 1.7);
    context.stroke();
    // Name and survey state.
    context.font = font(16, '700');
    context.fillStyle = p.surveyed ? '#7dffa8' : '#e8eefc';
    context.textAlign = 'center';
    context.fillText(p.surveyed ? `${p.name} ✓` : p.name, x, y + r + 24);
    context.font = font(12);
    context.fillStyle = PALETTE.muted;
    context.fillText(p.type, x, y + r + 42);
  }

  function drawAnomalies(state) {
    for (const a of state.anomalies) {
      const x = a.x - camera.x;
      const y = a.y - camera.y;
      if (x < -60 || x > FIELD.width + 60 || y < -60 || y > FIELD.height + 60) continue;
      const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * 2.4 + a.phase);
      context.strokeStyle = a.found ? 'rgba(125, 255, 168, 0.8)' : `rgba(255, 209, 102, ${0.45 + pulse * 0.5})`;
      context.lineWidth = 2;
      const rr = 14 + pulse * 4;
      context.beginPath();
      context.arc(x, y, rr, 0, TAU);
      context.stroke();
      context.fillStyle = a.found ? '#7dffa8' : '#ffd166';
      context.beginPath();
      context.arc(x, y, 4, 0, TAU);
      context.fill();
      context.font = font(12, '700');
      context.textAlign = 'center';
      context.fillStyle = a.found ? '#7dffa8' : '#ffd166';
      context.fillText(a.found ? '✓' : '?', x, y - rr - 6);
    }
  }

  function drawAsteroids(state) {
    for (const a of state.asteroids) {
      const x = a.x - camera.x;
      const y = a.y - camera.y;
      const r = a.radius;
      if (x < -r - 40 || x > FIELD.width + r + 40 || y < -r - 40 || y > FIELD.height + r + 40) continue;
      context.save();
      context.translate(x, y);
      context.rotate(a.rot);
      context.beginPath();
      for (let i = 0; i < a.verts.length; i += 1) {
        const ang = (i / a.verts.length) * TAU;
        const rr = r * a.verts[i];
        if (i === 0) context.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else context.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      context.closePath();
      if (a.crystal && !a.depleted) {
        const g = context.createRadialGradient(0, 0, 2, 0, 0, r);
        g.addColorStop(0, '#e9d5ff');
        g.addColorStop(0.6, '#a855f7');
        g.addColorStop(1, '#4c1d95');
        context.fillStyle = g;
        context.fill();
        context.strokeStyle = '#e9d5ff';
        context.lineWidth = 1.5;
        context.stroke();
        context.fillStyle = 'rgba(255,255,255,0.85)';
        context.beginPath();
        context.arc(-r * 0.3, -r * 0.3, r * 0.16, 0, TAU);
        context.fill();
      } else if (a.crystal) {
        context.fillStyle = '#3a3345';
        context.fill();
        context.strokeStyle = 'rgba(160,140,200,0.5)';
        context.lineWidth = 1;
        context.stroke();
      } else {
        const g = context.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r * 1.1);
        g.addColorStop(0, '#8a7f74');
        g.addColorStop(0.6, '#5d5348');
        g.addColorStop(1, '#2e2823');
        context.fillStyle = g;
        context.fill();
        context.strokeStyle = 'rgba(0,0,0,0.4)';
        context.lineWidth = 1;
        context.stroke();
      }
      context.restore();
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      context.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x - camera.x, p.y - camera.y, p.size, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawLabels(state) {
    context.font = font(15, '700');
    context.textAlign = 'center';
    for (const label of state.labels) {
      if (!label.active) continue;
      context.globalAlpha = clamp(label.life / 1.6, 0, 1);
      context.fillStyle = label.color;
      context.fillText(label.text, label.x - camera.x, label.y - camera.y);
    }
    context.globalAlpha = 1;
  }

  function drawScanPulse(state) {
    const pulse = state.scanPulse;
    if (!pulse) return;
    const frac = pulse.r / pulse.max;
    context.strokeStyle = `rgba(110, 231, 255, ${0.9 * (1 - frac)})`;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(state.ship.x - camera.x, state.ship.y - camera.y, pulse.r, 0, TAU);
    context.stroke();
    context.strokeStyle = `rgba(110, 231, 255, ${0.35 * (1 - frac)})`;
    context.lineWidth = 8;
    context.beginPath();
    context.arc(state.ship.x - camera.x, state.ship.y - camera.y, pulse.r * 0.92, 0, TAU);
    context.stroke();
  }

  function drawShip(state) {
    const ship = state.ship;
    const x = ship.x - camera.x;
    const y = ship.y - camera.y;
    // Engine trail.
    if (ship.thrusting) {
      const flame = 16 + Math.sin(state.elapsed * 40) * 5;
      context.save();
      context.translate(x, y);
      context.rotate(ship.angle);
      const fg = context.createLinearGradient(-14, 0, -14 - flame, 0);
      fg.addColorStop(0, 'rgba(255, 220, 130, 0.95)');
      fg.addColorStop(0.5, 'rgba(255, 140, 60, 0.8)');
      fg.addColorStop(1, 'rgba(255, 80, 40, 0)');
      context.fillStyle = fg;
      context.beginPath();
      context.moveTo(-13, -5);
      context.lineTo(-14 - flame, 0);
      context.lineTo(-13, 5);
      context.closePath();
      context.fill();
      context.restore();
    }
    const blink = state.invulnerable > 0 && Math.floor(state.invulnerable * 10) % 2 === 0;
    if (!blink) {
      context.save();
      context.translate(x, y);
      context.rotate(ship.angle);
      // Hull: a swept survey dart.
      const hg = context.createLinearGradient(-16, 0, 18, 0);
      hg.addColorStop(0, '#5d6f8f');
      hg.addColorStop(0.55, '#dfe9ff');
      hg.addColorStop(1, '#8fa3c8');
      context.fillStyle = hg;
      context.beginPath();
      context.moveTo(20, 0);
      context.lineTo(-12, -11);
      context.lineTo(-7, -4);
      context.lineTo(-7, 4);
      context.lineTo(-12, 11);
      context.closePath();
      context.fill();
      context.strokeStyle = '#6ee7ff';
      context.lineWidth = 1.5;
      context.stroke();
      // Canopy.
      context.fillStyle = '#6ee7ff';
      context.beginPath();
      context.arc(6, 0, 4.5, 0, TAU);
      context.fill();
      // Survey dish.
      context.strokeStyle = '#ffd166';
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(-10, 0, 5, -Math.PI / 2, Math.PI / 2);
      context.stroke();
      context.restore();
    }
    // Nav-target marker.
    if (state.navTarget) {
      const nx = state.navTarget.x - camera.x;
      const ny = state.navTarget.y - camera.y;
      context.strokeStyle = 'rgba(255, 209, 102, 0.85)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(nx, ny, 12, 0, TAU);
      context.stroke();
      context.beginPath();
      context.moveTo(nx - 18, ny);
      context.lineTo(nx - 7, ny);
      context.moveTo(nx + 7, ny);
      context.lineTo(nx + 18, ny);
      context.moveTo(nx, ny - 18);
      context.lineTo(nx, ny - 7);
      context.moveTo(nx, ny + 7);
      context.lineTo(nx, ny + 18);
      context.stroke();
    }
  }

  function drawWorld(state) {
    drawBackground(state);
    drawStation(state);
    for (const p of state.planets) drawPlanet(p);
    drawAnomalies(state);
    drawAsteroids(state);
    drawParticles(state);
    drawScanPulse(state);
    drawShip(state);
    drawLabels(state);
  }

  function drawTopBar(state) {
    panel(16, 12, FIELD.width - 32, 46);
    bar(30, 24, 210, 22, state.fuel / 100, PALETTE.fuel, 'FUEL', `${Math.ceil(state.fuel)}`);
    bar(252, 24, 210, 22, state.hull / 100, PALETTE.hull, 'HULL', `${Math.ceil(state.hull)}`);
    context.textBaseline = 'middle';
    text(`◆ CRYSTALS  ${state.crystals}/${CRYSTALS_NEEDED}`, 500, 36, 17, PALETTE.crystal, 'left', '700');
    text(`DATA  ${state.data}`, 700, 36, 17, PALETTE.data, 'left', '700');
    text(`SCORE  ${state.score}`, 880, 36, 17, PALETTE.text, 'left', '700');
    text(missionTime(state.elapsed), FIELD.width - 30, 36, 17, PALETTE.muted, 'right', '700');
    context.textBaseline = 'alphabetic';
  }

  function drawObjectives(state) {
    const surveyed = state.planets.filter((p) => p.surveyed).length;
    const docked = surveyed === PLANETS.length && state.crystals >= CRYSTALS_NEEDED;
    const lines = [
      { done: surveyed === PLANETS.length, text: `Survey planets  ${surveyed}/${PLANETS.length}` },
      { done: state.crystals >= CRYSTALS_NEEDED, text: `Mine crystals  ${state.crystals}/${CRYSTALS_NEEDED}` },
      { done: docked && state.docked, text: 'Dock at Waypoint Alpha' },
    ];
    // Docking needs the ship slow as well as close: say so while the player is inside
    // the dock radius but above dock speed, or the mission looks finished-but-stuck.
    const dStation = Math.hypot(state.ship.x - STATION.x, state.ship.y - STATION.y);
    const speed = Math.hypot(state.ship.vx, state.ship.vy);
    if (docked && !state.docked && dStation < STATION.dockRadius && speed >= STATION.dockSpeed) {
      lines.push({ done: false, text: `Slow down to dock — ${Math.round(speed)}`, warn: true });
    }
    panel(16, 70, 250, 30 + lines.length * 26);
    text('OBJECTIVES', 30, 94, 13, PALETTE.accent, 'left', '700');
    lines.forEach((line, i) => {
      const y = 118 + i * 26;
      context.font = font(15);
      context.fillStyle = line.warn ? '#ff6b6b' : line.done ? '#7dffa8' : '#e8eefc';
      context.textAlign = 'left';
      context.fillText(line.warn ? '!' : line.done ? '✓' : '○', 30, y);
      context.fillText(line.text, 52, y);
    });
  }

  function drawLog(state) {
    const entries = state.log.slice(-LOG_VISIBLE);
    const lineHeight = 17;
    let lines = 0;
    const wrapped = entries.map((e) => {
      context.font = font(13);
      const ws = wrapText(context, `${missionTime(e.t)} — ${e.text}`, LOG_W - 28);
      lines += ws.length;
      return { e, ws };
    });
    const height = 34 + lines * lineHeight + 10;
    panel(LOG_X, 70, LOG_W, height);
    text('DISCOVERY LOG', LOG_X + 14, 94, 13, PALETTE.accent, 'left', '700');
    let y = 112;
    for (const { ws } of wrapped) {
      for (const line of ws) {
        context.font = font(13);
        context.fillStyle = '#d5deef';
        context.textAlign = 'left';
        context.fillText(line, LOG_X + 14, y);
        y += lineHeight;
      }
    }
  }

  function drawMinimap(state) {
    const mw = 210;
    const mh = 150;
    const mx = 16;
    const my = FIELD.height - mh - 16;
    panel(mx, my, mw, mh);
    // Plot area starts below the title line so dots never sit on "SECTOR MAP".
    const plotTop = my + 22;
    const plotH = mh - 30;
    const sx = mw / WORLD.width;
    const sy = plotH / WORLD.height;
    const px = (x) => mx + x * sx;
    const py = (y) => plotTop + y * sy;
    // Station.
    context.fillStyle = '#6ee7ff';
    context.beginPath();
    context.arc(px(STATION.x), py(STATION.y), 4, 0, TAU);
    context.fill();
    // Planets.
    for (const p of state.planets) {
      context.fillStyle = p.surveyed ? '#7dffa8' : p.base;
      context.beginPath();
      context.arc(px(p.x), py(p.y), p.surveyed ? 4.5 : 3.5, 0, TAU);
      context.fill();
    }
    // Anomalies.
    for (const a of state.anomalies) {
      context.fillStyle = a.found ? '#7dffa8' : '#ffd166';
      context.fillRect(px(a.x) - 2, py(a.y) - 2, 4, 4);
    }
    // Crystal asteroids.
    for (const a of state.asteroids) {
      if (!a.crystal || a.depleted) continue;
      context.fillStyle = '#c084fc';
      context.fillRect(px(a.x) - 1.5, py(a.y) - 1.5, 3, 3);
    }
    // Ship.
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(px(state.ship.x), py(state.ship.y), 4, 0, TAU);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.7)';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(px(state.ship.x), py(state.ship.y), 6.5, 0, TAU);
    context.stroke();
    // View frame.
    context.strokeStyle = 'rgba(255,255,255,0.35)';
    context.lineWidth = 1;
    context.strokeRect(px(camera.x), py(camera.y), FIELD.width * sx, FIELD.height * sy);
    text('SECTOR MAP', mx + 8, my + 14, 11, PALETTE.muted, 'left', '700');
  }

  function drawHints() {
    const lines = [
      'W thrust · A/D turn · S brake',
      'Click — set nav target · Space — scan',
      'E — mine crystal · P pause · M mute · R restart',
    ];
    // A dark backing keeps the hints readable over bright planets.
    context.font = font(13);
    let widest = 0;
    for (const line of lines) widest = Math.max(widest, context.measureText(line).width);
    roundRect(FIELD.width - 24 - widest - 16, FIELD.height - 70, widest + 32, 62, 8);
    context.fillStyle = 'rgba(8, 12, 28, 0.6)';
    context.fill();
    context.textBaseline = 'alphabetic';
    lines.forEach((line, i) => {
      text(line, FIELD.width - 24, FIELD.height - 52 + i * 18, 13, PALETTE.muted, 'right');
    });
  }

  function drawHud(state) {
    drawTopBar(state);
    drawObjectives(state);
    drawLog(state);
    drawMinimap(state);
    drawHints();
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const lineHeight = 30;
    const height = 150 + lines.length * lineHeight + 70;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    panel(x, y, width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 76, 44, accent || PALETTE.text, 'center', '800');
    lines.forEach((line, i) => {
      text(line, FIELD.width / 2, y + 138 + i * lineHeight, 19, PALETTE.muted, 'center');
    });
    text(prompt, FIELD.width / 2, y + height - 36, 20, PALETTE.accent, 'center', '700');
  }

  /** Paint one frame: the sector, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    updateCamera(state, screen);
    drawWorld(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('STARWARD SURVEY', [
        'Pilot the survey vessel SS Kestrel across the uncharted Vela Reach.',
        'Survey all six worlds, mine 10 void crystals, and dock home.',
        'Scan with Space. Mine with E. Click anywhere to set a nav target.',
        best > 0 ? `Best score: ${best}` : 'No survey flown yet — the Reach is waiting.',
      ], 'Press Space or click to launch', PALETTE.cyan);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The Reach will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_COMPLETE) {
      drawPanel('MISSION COMPLETE', [
        `Rank: ${state.rank}`,
        `Surveyed ${state.planets.filter((p) => p.surveyed).length}/6 planets · ${state.crystals} crystals · ${state.data} DATA`,
        `Time ${missionTime(state.elapsed)} · Score ${state.score}`,
        best > 0 ? `Best score: ${best}` : '',
      ].filter((l) => l !== ''), 'Press R to fly again', '#7dffa8');
    } else if (screen === SCREEN_OVER) {
      const reason = state.overReason === 'stranded'
        ? 'Out of fuel, adrift far from Waypoint Alpha.'
        : 'The Kestrel broke apart under the hits.';
      drawPanel(state.overReason === 'stranded' ? 'STRANDED' : 'SHIP LOST', [
        reason,
        `Surveyed ${state.planets.filter((p) => p.surveyed).length}/6 planets · ${state.crystals} crystals · ${state.data} DATA`,
        `Time ${missionTime(state.elapsed)} · Score ${state.score}`,
      ], 'Press R to fly again', PALETTE.red);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, screenToWorld, camera };
}
