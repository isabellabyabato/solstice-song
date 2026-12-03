// NMDE 401 "Endless" / Earth System — shared engine for all four seasons.
//
// Each season (seasons/*.js) only describes its scene as soft density blobs
// in five ink colors. This engine turns those blobs into the final look:
// hand-drawn watercolor-pen flow lines (or riso prints), with a liquid wiggle
// and paper texture, and handles the chain between seasons, the full-year
// mode, the UI and the exports.
//
// Earth System rules:
// 1. Use 1 thing from the previous season in your season, and change it.
//    -> each season's handoff() feeds the next season's build().
// 2. The climate slider changes how fast the season turns into the next one
//    and how intense it is. -> SHARED.seasonClock() and SHARED.intensity().
// 3. Only gradients, on a white background.

const { FRAMES, W, H } = SHARED;
const TAU = Math.PI * 2;
const ORDER = ['winter', 'spring', 'summer', 'autumn'];
const SEASONS = {};
const YEAR_FRAMES = FRAMES; // the whole year is 220 frames
const PER_SEASON = YEAR_FRAMES / ORDER.length; // 55 frames per season
const BLEND_FRAMES = 8; // last frames of each season morph into the next one

// Ink colors. Overprints mix (pink + blue = purple, yellow + green = lime).
const INKS = [
  { name: 'blue', rgb: [0, 120, 191], off: [-4, 3] },
  { name: 'green', rgb: [0, 169, 92], off: [3, 4] },
  { name: 'yellow', rgb: [255, 232, 0], off: [0, -3] },
  { name: 'orange', rgb: [255, 108, 47], off: [4, -1] },
  { name: 'pink', rgb: [255, 72, 176], off: [-3, -4] },
];
const INK = { blue: 0, green: 1, yellow: 2, orange: 3, pink: 4 };

// The ink colors actually printed this frame. A season can swap an ink's
// color with inkColors (Winter prints its green as pine); in the full year
// the colors blend during the morph into the next season.
const RGB = INKS.map((ink) => ink.rgb.slice());
function setInkColors(name, nextName = null, a = 0) {
  const own = (SEASONS[name] && SEASONS[name].inkColors) || {};
  const next = (nextName && SEASONS[nextName] && SEASONS[nextName].inkColors) || {};
  INKS.forEach((ink, k) => {
    const c0 = own[ink.name] || ink.rgb;
    const c1 = next[ink.name] || ink.rgb;
    for (let j = 0; j < 3; j++) RGB[k][j] = c0[j] + (c1[j] - c0[j]) * a;
  });
}

// Density fields are computed at 1/3 resolution.
const LW = 640, LH = 360, SC = W / LW;
const fields = INKS.map(() => new Float32Array(LW * LH));
const blendBufs = INKS.map(() => new Float32Array(LW * LH));
const inkCanvases = INKS.map(() => {
  const c = document.createElement('canvas');
  c.width = LW;
  c.height = LH;
  return c;
});
const inkImgs = inkCanvases.map((c) => c.getContext('2d').createImageData(LW, LH));

let mode = 'spring'; // a season name, or 'year'
let style = 'riso'; // 'riso' (flow lines are switched off for now; the code is kept)
let warming = 0;
let mirror = 7; // starts on 7; 1 = normal; each step adds another mirrored slice (can be fractional while animating)
// Slider targets. The shown values ease toward them so changes animate.
let warmTarget = 0;
let mirrorTarget = 7;
// Threshold: how much density it takes for ink to print solid.
// Ramp: how soft the edge is around that threshold.
let threshold = 0.55, thresholdTarget = 0.55;
let ramp = 0.04, rampTarget = 0.04;
let builtWarming = -1;
let seedVal = 7;
let frame = 1;
let playing = false;
let live = true;
let tLive = 0;
let states = {};
let handoffs = {};

const canvas = document.createElement('canvas');
canvas.width = W;
canvas.height = H;
const out = canvas.getContext('2d');
document.getElementById('stage').appendChild(canvas);

const comp = document.createElement('canvas');
comp.width = W;
comp.height = H;
const cc = comp.getContext('2d');
cc.imageSmoothingEnabled = true;
cc.imageSmoothingQuality = 'high';

let paper = null;
let grain = null;

// ---------- helpers (also used by the season files) ----------

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeIn = (x) => clamp(x) * clamp(x);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
function shuffle(r, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const NOISE_LEN = LW * LH * 2;
const noise = new Float32Array(NOISE_LEN);
{
  const rn = rng(42);
  for (let i = 0; i < NOISE_LEN; i++) noise[i] = rn();
}

// Adds one soft elliptical blob of density to one ink field (a metaball).
function addBlob(k, x, y, rx, ry, rot, s) {
  if (s <= 0.001 || rx < 1 || ry < 1) return;
  const F = fields[k];
  const cx = x / SC, cy = y / SC, ax = rx / SC, ay = ry / SC;
  const R = Math.max(ax, ay);
  const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(LW - 1, Math.ceil(cx + R));
  const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(LH - 1, Math.ceil(cy + R));
  if (x0 > x1 || y0 > y1) return;
  const co = Math.cos(rot), si = Math.sin(rot);
  const iax = 1 / ax, iay = 1 / ay;
  for (let j = y0; j <= y1; j++) {
    const dy = j - cy;
    let idx = j * LW + x0;
    for (let i = x0; i <= x1; i++, idx++) {
      const dx = i - cx;
      const u = (dx * co + dy * si) * iax;
      const v = (-dx * si + dy * co) * iay;
      const q = u * u + v * v;
      if (q < 1) {
        const w = 1 - q;
        F[idx] += s * w * w;
      }
    }
  }
}

// Same blob into several inks at once: inks = { pink: 1, yellow: 0.4 }.
function add(x, y, rx, ry, rot, s, inks) {
  for (const k in inks) addBlob(INK[k], x, y, rx, ry, rot, s * inks[k]);
}

// Mix two ink sets: a*(1-t) + b*t.
function mixInks(a, b, t) {
  const o = {};
  for (const k in a) o[k] = (o[k] || 0) + a[k] * (1 - t);
  for (const k in b) o[k] = (o[k] || 0) + b[k] * t;
  return o;
}

// A band of big drifting color clouds across the frame, so a season's
// background is color instead of empty paper. palette: list of ink sets.
function colorBand(t, palette, y, fade = 1, n = 7, phase = 0) {
  if (fade <= 0) return;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * W + Math.sin(t * 0.13 + i * 1.7 + phase) * W * 0.05;
    const yy = y * H + Math.cos(t * 0.11 + i * 2.3 + phase) * H * 0.06;
    add(x, yy, (W / n) * 1.2, H * 0.24, Math.sin(i * 1.3 + phase) * 0.35, 1.75 * fade, palette[(i + Math.round(phase)) % palette.length]);
  }
}

// ---------- pad pops (APC40 clip grid) ----------
// Each pad press drops a shape from the PREVIOUS season into the scene at the
// pad's spot (column = left to right, row = top to bottom). It pops in,
// wiggles and fades. Shapes are density blobs, so they print in the current
// style and get mirrored like everything else.

const pops = [];
const POP_LIFE = 1.8; // seconds

const POP_SHAPES = {
  // shapes Winter receives (from Autumn)
  winter: ['leaf', 'pumpkin', 'apple'],
  // shapes Spring receives (from Winter)
  spring: ['snowflake', 'holly', 'bulb'],
  // shapes Summer receives (from Spring)
  summer: ['flower', 'egg', 'hatchlings'],
  // shapes Autumn receives (from Summer)
  autumn: ['sun', 'firework', 'ball'],
};

function popShape(kind, x, y, R, k, rot, t, salt) {
  const a = 1 - smooth(0.65, 1, k); // fade out
  if (a <= 0) return;
  let part = 0;
  const P = (ox, oy, rx, ry, rr, sd, inks) => add(x + ox, y + oy, rx, ry, rr, sd * a, popTint ? popTint[(part++ + salt) % popTint.length] : inks);
  switch (kind) {
    case 'leaf':
      P(0, 0, R, R * 0.42, rot, 1.4, salt % 2 ? { orange: 1, pink: 0.5 } : { yellow: 1, orange: 0.4 });
      P(Math.cos(rot) * R * 0.95, Math.sin(rot) * R * 0.95, R * 0.3, R * 0.06 + 2, rot, 1, { orange: 0.6, blue: 0.4 });
      break;
    case 'pumpkin':
      for (let i = -2; i <= 2; i++) P(i * R * 0.24, Math.abs(i) * R * 0.05, R * (0.4 - Math.abs(i) * 0.06), R * (0.6 - Math.abs(i) * 0.08), 0, 1.3, { orange: 1 });
      P(R * 0.05, -R * 0.65, R * 0.08, R * 0.2, 0.3, 1.2, { green: 1 });
      break;
    case 'apple':
      P(0, 0, R * 0.6, R * 0.58, 0, 1.4, { pink: 0.9, orange: 0.7 });
      P(R * 0.25, -R * 0.62, R * 0.28, R * 0.11, -0.6, 1.2, { green: 1 });
      break;
    case 'snowflake':
      P(0, 0, R * 0.18, R * 0.18, 0, 1.3, { blue: 1 });
      for (let i = 0; i < 6; i++) {
        const an = rot + (i / 6) * TAU;
        P(Math.cos(an) * R * 0.32, Math.sin(an) * R * 0.32, R * 0.36, R * 0.06 + 2, an, 1.3, { blue: 1, pink: 0.2 });
        for (const sd of [-1, 1]) {
          const bx = Math.cos(an) * R * 0.48, by = Math.sin(an) * R * 0.48;
          P(bx + Math.cos(an + sd) * R * 0.1, by + Math.sin(an + sd) * R * 0.1, R * 0.14, R * 0.04 + 1.5, an + sd, 1.2, { blue: 1 });
        }
      }
      break;
    case 'holly':
      P(-R * 0.45, 0, R * 0.6, R * 0.24, -0.4, 1.3, { green: 1, blue: 0.2 });
      P(R * 0.45, 0, R * 0.6, R * 0.24, 0.4, 1.3, { green: 1, blue: 0.2 });
      for (let b = 0; b < 3; b++) P((b - 1) * R * 0.2, -R * 0.1 - (b === 1 ? R * 0.14 : 0), R * 0.15, R * 0.15, 0, 1.4, { pink: 1, orange: 0.6 });
      break;
    case 'bulb': {
      const ink = ['yellow', 'pink', 'orange', 'green', 'blue'][salt % 5];
      P(0, 0, R * 0.32, R * 0.48, rot * 0.2, 1.4, { [ink]: 1 });
      P(0, 0, R, R, 0, 0.5, { [ink]: 0.8 });
      P(0, -R * 0.52, R * 0.14, R * 0.1, 0, 1.2, { blue: 0.6, green: 0.3 });
      break;
    }
    case 'flower':
      for (let i = 0; i < 6; i++) {
        const an = rot + (i / 6) * TAU;
        P(Math.cos(an) * R * 0.45, Math.sin(an) * R * 0.45, R * 0.42, R * 0.22, an, 1.3, salt % 2 ? { pink: 1 } : { blue: 0.85, pink: 0.55 });
      }
      P(0, 0, R * 0.28, R * 0.28, 0, 1.4, { yellow: 1 });
      break;
    case 'egg':
      P(0, 0, R * 0.5, R * 0.66, 0, 1.3, { blue: 0.9 });
      P(0, R * 0.05, R * 0.24, R * 0.24, 0, 1.4, { yellow: 1 });
      P(0, 0, R * 1.1, R * 1.1, 0, 0.45, { pink: 0.5, yellow: 0.35 });
      break;
    case 'hatchlings':
      for (let i = 0; i < 5; i++) {
        const an = (i / 5) * TAU + rot;
        const d = R * 0.25 + k * R * 0.9;
        const hop = Math.abs(Math.sin(t * 6 + i)) * R * 0.15;
        P(Math.cos(an) * d, Math.sin(an) * d * 0.6 - hop - k * R * 0.5, R * 0.2, R * 0.22, 0, 1.4, { [['pink', 'blue', 'yellow', 'orange', 'green'][(i + salt) % 5]]: 1 });
      }
      break;
    case 'sun':
      P(0, 0, R * 0.42, R * 0.42, 0, 1.4, { yellow: 1, orange: 0.3 });
      P(0, 0, R * 0.25, R * 0.25, 0, 0.9, { orange: 1 });
      for (let i = 0; i < 12; i++) {
        const an = rot + (i / 12) * TAU;
        const L = R * (i % 2 ? 0.25 : 0.38);
        P(Math.cos(an) * (R * 0.52 + L * 0.6), Math.sin(an) * (R * 0.52 + L * 0.6), L, R * 0.045 + 2, an, 1.3, { yellow: 1, orange: 0.3 });
      }
      break;
    case 'firework': {
      const ink = ['yellow', 'pink', 'orange', 'blue'][salt % 4];
      const open = easeOut(k * 2.5);
      for (let i = 0; i < 12; i++) {
        const an = rot + (i / 12) * TAU;
        const d = R * 0.6 * open;
        P(Math.cos(an) * d, Math.sin(an) * d, R * 0.32 * open + 2, R * 0.05 + 2, an, 1.3, { [ink]: 1 });
        P(Math.cos(an) * d * 1.7, Math.sin(an) * d * 1.7, R * 0.07, R * 0.07, 0, 1.2, { [ink]: 1 });
      }
      break;
    }
    case 'ball':
      for (let i = 0; i < 3; i++) {
        const an = rot + t * 2 + (i / 3) * TAU;
        P(Math.cos(an) * R * 0.27, Math.sin(an) * R * 0.27, R * 0.38, R * 0.26, an, 1.3, [{ pink: 1 }, { yellow: 1 }, { blue: 1 }][i]);
      }
      break;
  }
}

// Which season is on screen right now (the year mode changes with the frame).
function currentSeason() {
  if (mode !== 'year') return mode;
  return ORDER[Math.min(ORDER.length - 1, Math.floor((frame - 1) / PER_SEASON))];
}

function triggerPop(col, row) {
  const season = currentSeason();
  const shapes = POP_SHAPES[season];
  const salt = Math.floor(Math.random() * 1000);
  pops.push({
    kind: shapes[(col + row) % shapes.length],
    x: ((col + 0.5) / 8) * W + (Math.random() - 0.5) * 60,
    y: ((row + 0.5) / 5) * H + (Math.random() - 0.5) * 40,
    R: H * (0.2 + 0.12 * Math.random()),
    rot: Math.random() * TAU,
    start: tLive,
    salt,
  });
  if (pops.length > 24) pops.shift();
}

function drawPops(t) {
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i];
    const k = (tLive - p.start) / POP_LIFE;
    if (k >= 1) { pops.splice(i, 1); continue; }
    const pop = easeOut(k * 4) * (1 + 0.12 * Math.sin(k * 18) * (1 - k)); // pop in with a little wobble
    const wig = Math.sin(t * 5 + p.salt) * 0.15;
    popShape(p.kind, p.x, p.y - k * 40, p.R * pop, k, p.rot + wig + k * 0.8, t, p.salt);
  }
}

// ---------- radial shapes (every sound) ----------
// Each sound launches a shape from the previous season out of the center,
// like a kaleidoscope. With the mirror on, it travels through the slice the
// mirror copies (so it blooms in every slice); with no mirror, six copies
// burst out in a ring. The same sound always launches the same shape.
const rads = [];
const RAD_LIFE = 6; // seconds for a shape to fly out (slow)
function hashStr(str) { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
// Tap shapes in Autumn print in reds (red = pink over orange).
const TAP_TINT = { autumn: [{ orange: 1, pink: 1 }, { pink: 1, orange: 0.75 }, { yellow: 1, orange: 0.3 }, { orange: 1, pink: 0.55 }, { pink: 1, orange: 0.9 }], // reds + a little golden yellow
  winter: [{ blue: 1 }, { blue: 1 }, { blue: 0.9, pink: 0.55 }, { blue: 1 }, { blue: 0.85 }] }; // icy blue + a little purple
let popTint = null;

function spawnRadial(name) {
  const shapes = POP_SHAPES[currentSeason()];
  const h = hashStr(name);
  rads.push({ season: currentSeason(), kind: shapes[h % shapes.length], start: tLive, R: H * (0.15 + 0.08 * ((h >> 3) % 10) / 10), a0: Math.random() * TAU, spin: ((h >> 7) % 2 ? 1 : -1) * (1 + Math.random()), salt: h % 1000 });
  if (rads.length > 40) rads.shift();
}
function drawRadials(t) {
  for (let i = rads.length - 1; i >= 0; i--) {
    const r = rads[i];
    const k = (tLive - r.start) / RAD_LIFE;
    if (k >= 1) { rads.splice(i, 1); continue; }
    const dist = 15 + easeOut(k) * Math.hypot(W, H) * 0.46;
    const size = r.R * (0.25 + 1.1 * easeOut(k * 1.4));
    const rot = r.a0 + r.spin * k * 2.5;
    let angles;
    if (mirror > 1.001) {
      const N = 2 * (Math.max(2, Math.ceil(mirror)) - 1);
      angles = [Math.PI / 2 + (TAU / N) * 0.5];
    } else {
      angles = Array.from({ length: 6 }, (_, j) => r.a0 + (j / 6) * TAU);
    }
    popTint = TAP_TINT[r.season] || null;
    for (const a of angles) popShape(r.kind, W / 2 + Math.cos(a) * dist, H / 2 + Math.sin(a) * dist, size, k, rot + a, t, r.salt);
    popTint = null;
  }
}

// ---------- season chain ----------

// Rule 1: every season takes the previous season's handoff as its input.
// Winter is first in the year but takes from Autumn, so the chain runs twice:
// the first lap starts from a stand-in for Autumn's leaves, the second lap
// uses the real handoffs all the way round.
function buildAll() {
  builtWarming = warming;
  const I = SHARED.intensity(warming);
  document.querySelectorAll('.wiggle-disp').forEach((el) => el.setAttribute('scale', String(Math.round(30 + 26 * (I - 1)))));
  let input = SEASONS.autumn.standIn(rng(seedVal + 900));
  for (let lap = 0; lap < 2; lap++) {
    for (const name of ORDER) {
      states[name] = SEASONS[name].build(seedVal, I, input);
      handoffs[name] = SEASONS[name].handoff(states[name]);
      input = handoffs[name];
    }
  }
  if (!grain) {
    const g = document.createElement('canvas');
    g.width = g.height = 256;
    const gx = g.getContext('2d');
    const img = gx.createImageData(256, 256);
    const rg = rng(99);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 90 + rg() * 165;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = rg() * 40;
    }
    gx.putImageData(img, 0, 0);
    grain = cc.createPattern(g, 'repeat');
  }
}

function clearFields() {
  for (const F of fields) F.fill(0);
}

function runSeason(name, localFrame, t, I) {
  const c = SHARED.seasonClock(localFrame, warming);
  return { season: name, ...SEASONS[name].scene(states[name], c, t, I) };
}

// Fills the ink fields for one frame of the current mode.
// Four-season blend: when blendWeights is set ({ winter: 0.4, spring: 0.6, ... }),
// each season's scene is drawn at blendFrame and their densities and ink
// colors are mixed by weight. Used for the corner-gradient template layout.
let blendWeights = null, blendFrame = 120;
const blendAcc = INKS.map(() => new Float32Array(LW * LH));
function sceneBlend(t, I) {
  for (const A of blendAcc) A.fill(0);
  const rgb = [0, 0, 0].map(() => [0, 0, 0]).slice(0, 0);
  const col = INKS.map(() => [0, 0, 0]);
  let w2 = 0, wsum = 0;
  for (const name of ORDER) w2 += (blendWeights[name] || 0) ** 2;
  for (const name of ORDER) {
    const w = blendWeights[name] || 0;
    if (w < 0.01) continue;
    clearFields();
    runSeason(name, blendFrame, t, I);
    const k = w / w2; // keeps a corner at full strength and blends stay dense
    for (let i = 0; i < fields.length; i++) {
      const F = fields[i], A = blendAcc[i];
      for (let j = 0; j < F.length; j++) A[j] += F[j] * k;
    }
    const own = (SEASONS[name] && SEASONS[name].inkColors) || {};
    INKS.forEach((ink, i) => { const c = own[ink.name] || ink.rgb; for (let j = 0; j < 3; j++) col[i][j] += c[j] * w; });
    wsum += w;
  }
  for (let i = 0; i < fields.length; i++) fields[i].set(blendAcc[i]);
  INKS.forEach((ink, i) => { for (let j = 0; j < 3; j++) RGB[i][j] = col[i][j] / (wsum || 1); });
}

function scene(f, t, I) {
  if (blendWeights) {
    sceneBlend(t, I);
    if (!exporting) { drawPops(t); drawRadials(t); }
    return { blend: { ...blendWeights } };
  }
  clearFields();
  if (mode !== 'year') {
    setInkColors(mode);
    const st = runSeason(mode, f, t, I);
    if (!exporting) { drawPops(t); drawRadials(t); }
    return st;
  }

  // Full year in 220 frames: Winter 1-55, Spring 56-110, Summer 111-165,
  // Autumn 166-220. Each season plays its whole 220-frame clock squeezed into
  // 55 frames. In its last frames the blobs morph into the first frame of the
  // next season (Autumn morphs back into Winter, so the year loops).
  const k = Math.min(ORDER.length - 1, Math.floor((f - 1) / PER_SEASON));
  const q = f - 1 - k * PER_SEASON; // 0..54
  const lf = 1 + (q * (FRAMES - 1)) / (PER_SEASON - 1);
  const a = smooth(PER_SEASON - BLEND_FRAMES, PER_SEASON, q + 1);
  setInkColors(ORDER[k], ORDER[(k + 1) % ORDER.length], a);
  const stats = runSeason(ORDER[k], lf, t, I);
  if (a > 0) {
    for (let i = 0; i < fields.length; i++) blendBufs[i].set(fields[i]);
    clearFields();
    runSeason(ORDER[(k + 1) % ORDER.length], 1, t, I);
    for (let i = 0; i < fields.length; i++) {
      const F = fields[i], B = blendBufs[i];
      for (let j = 0; j < F.length; j++) F[j] = B[j] * (1 - a) + F[j] * a;
    }
  }
  if (!exporting) { drawPops(t); drawRadials(t); }
  return { ...stats, yearFrame: f, morph: +a.toFixed(3) };
}

// ---------- riso print ----------
// Flow lines style uses inkUp(…, noHalo) for its watercolor wash.
// Riso style uses inkUpRiso(): flat spot-color ink with knockouts, speckle
// grain, blotchy coverage and misregistered layers.

function inkUp(boil, I, noHalo = false) {
  const TH = threshold;
  const bands = 5 + 3 * (I - 1);
  const strength = 0.92 + 0.08 * (I - 1);
  const n = LW * LH;
  for (let k = 0; k < INKS.length; k++) {
    const F = fields[k];
    const data = inkImgs[k].data;
    const [r, g, b] = RGB[k];
    const noff = k * 997 + boil * 7919;
    for (let i = 0; i < n; i++) {
      const d = F[i];
      let a = 0;
      if (d > 0.02) {
        const halo = noHalo ? 0 : 0.24 * smooth(0.03, TH, d);
        let core = smooth(TH - ramp, TH + ramp, d);
        if (core > 0) {
          const band = 0.5 + 0.5 * Math.cos(d * bands * TAU);
          core -= 0.32 * band * smooth(TH, TH + 0.6, d);
        }
        a = Math.max(halo, core) * (0.78 + 0.44 * noise[(i + noff) % NOISE_LEN]) * strength;
        a = a > 1 ? 1 : a;
      }
      const p = i * 4;
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = a * 255;
    }
    inkCanvases[k].getContext('2d').putImageData(inkImgs[k], 0, 0);
  }
}

// Which inks print on top of the others (they mix where they overlap).
// The rest knock each other out, leaving a thin gap of white paper where
// two of them meet, like a riso stencil that doesn't quite line up.
const OVERPRINT = { blue: false, green: false, yellow: true, orange: false, pink: true };
const max1 = new Float32Array(LW * LH);
const max2 = new Float32Array(LW * LH);

function inkUpRiso(boil, I) {
  const n = LW * LH;
  const knockIdx = INKS.map((ink, k) => (OVERPRINT[ink.name] ? -1 : k)).filter((k) => k >= 0);
  // Strongest and second-strongest knockout ink in each cell.
  for (let i = 0; i < n; i++) {
    let m1 = 0, m2 = 0;
    for (const k of knockIdx) {
      const d = fields[k][i];
      if (d > m1) { m2 = m1; m1 = d; } else if (d > m2) m2 = d;
    }
    max1[i] = m1;
    max2[i] = m2;
  }
  const TH = threshold;
  const GAP = 0.05 + 0.02 * (I - 1);
  for (let k = 0; k < INKS.length; k++) {
    const F = fields[k];
    const over = OVERPRINT[INKS[k].name];
    const data = inkImgs[k].data;
    const [r, g, b] = RGB[k];
    const noff = k * 997 + boil * 7919;
    for (let i = 0; i < n; i++) {
      const d = F[i];
      let a = 0;
      if (d > 0.04) {
        // Flat ink above the threshold, a sparse speckled tint below it.
        const core = smooth(TH - ramp, TH + ramp, d);
        const tint = 0.2 * smooth(0.08, TH, d);
        let knock = 1;
        if (!over) {
          const other = d >= max1[i] ? max2[i] : max1[i];
          knock = smooth(-GAP * 0.3, GAP, d - other); // white gap where two inks meet
        }
        a = Math.max(tint, core) * knock * (0.86 + 0.28 * noise[(i + noff) % NOISE_LEN]);
        a = a > 1 ? 1 : a;
      }
      const p = i * 4;
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = a * 255;
    }
    inkCanvases[k].getContext('2d').putImageData(inkImgs[k], 0, 0);
  }
}

// Full-resolution riso textures, made once:
// speckle = tiny white flecks where ink didn't take;
// mottle  = big soft patches where the ink went on thinner.
let speckle = null;
let mottle = null;
function makeRisoTextures() {
  const sp = document.createElement('canvas');
  sp.width = sp.height = 512;
  const sx = sp.getContext('2d');
  const img = sx.createImageData(512, 512);
  const r = rng(1234);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = r();
    // Mostly tiny holes, sometimes a bigger fleck.
    const a = v < 0.16 ? 140 + r() * 115 : v < 0.45 ? r() * 70 : 0;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
    img.data[i + 3] = a;
  }
  sx.putImageData(img, 0, 0);
  // Clump some flecks together so the grain isn't perfectly even.
  const clump = document.createElement('canvas');
  clump.width = clump.height = 512;
  const cx = clump.getContext('2d');
  cx.drawImage(sp, 0, 0);
  cx.globalAlpha = 0.6;
  cx.filter = 'blur(0.6px)';
  cx.drawImage(sp, 1, 1);
  speckle = cx.createPattern(clump, 'repeat');

  const m = document.createElement('canvas');
  m.width = 64;
  m.height = 36;
  const mx = m.getContext('2d');
  const mi = mx.createImageData(64, 36);
  const r2 = rng(4321);
  for (let i = 0; i < mi.data.length; i += 4) {
    mi.data[i] = mi.data[i + 1] = mi.data[i + 2] = 0;
    mi.data[i + 3] = Math.round(255 * clamp((r2() - 0.45) * 1.6));
  }
  mx.putImageData(mi, 0, 0);
  mottle = document.createElement('canvas');
  mottle.width = W;
  mottle.height = H;
  const mo = mottle.getContext('2d');
  mo.filter = 'blur(18px)';
  mo.drawImage(m, -40, -40, W + 80, H + 80);
}

const risoLayer = document.createElement('canvas');
risoLayer.width = W;
risoLayer.height = H;
const rl = risoLayer.getContext('2d');
rl.imageSmoothingEnabled = true;
rl.imageSmoothingQuality = 'high';

// Misregistration: each drum is a little off in position and angle,
// and wanders slightly from print to print.
const DRUM = [
  { dx: -7, dy: 5, rot: 0.0035 },
  { dx: 6, dy: 7, rot: -0.003 },
  { dx: 1, dy: -6, rot: 0.0015 },
  { dx: 8, dy: -2, rot: -0.002 },
  { dx: -5, dy: -7, rot: 0.0025 },
];
const JITTER = [[0, 0], [2, -1.5], [-1.5, 2]];

function printRiso(boil, I) {
  inkUpRiso(boil, I);
  if (!speckle) makeRisoTextures();
  cc.globalCompositeOperation = 'source-over';
  cc.globalAlpha = 1;
  cc.filter = 'none';
  cc.fillStyle = '#fff';
  cc.fillRect(0, 0, W, H);
  const [jx, jy] = JITTER[((boil % 3) + 3) % 3];
  INKS.forEach((ink, k) => {
    // One ink layer at full size, with its own speckle and thin patches.
    rl.globalCompositeOperation = 'source-over';
    rl.globalAlpha = 1;
    rl.clearRect(0, 0, W, H);
    rl.drawImage(inkCanvases[k], 0, 0, W, H);
    rl.globalCompositeOperation = 'destination-out';
    rl.save();
    rl.translate(-(k * 173 + boil * 61) % 512, -(k * 97 + boil * 211) % 512);
    rl.fillStyle = speckle;
    rl.fillRect(0, 0, W + 512, H + 512);
    rl.restore();
    rl.globalAlpha = 0.35;
    rl.drawImage(mottle, ((k * 211) % 300) - 150, ((k * 137) % 200) - 100, W + 300, H + 200);
    rl.globalAlpha = 1;
    rl.globalCompositeOperation = 'source-over';

    // Print it, slightly out of register.
    const d = DRUM[k];
    const m = 0.7 + 0.3 * I;
    cc.save();
    cc.globalCompositeOperation = 'multiply';
    cc.translate(W / 2 + d.dx * m + jx * (k % 2 ? 1 : -1), H / 2 + d.dy * m + jy * (k % 2 ? -1 : 1));
    cc.rotate(d.rot * m);
    cc.drawImage(risoLayer, -W / 2, -H / 2);
    cc.restore();
  });
  cc.globalCompositeOperation = 'source-over';
  cc.globalAlpha = 0.35;
  cc.fillStyle = grain;
  cc.fillRect(0, 0, W, H);
  cc.globalAlpha = 1;
}

function makePaper() {
  const p = document.createElement('canvas');
  p.width = W;
  p.height = H;
  const pc = p.getContext('2d');
  pc.filter = 'url(#paper)';
  pc.fillStyle = '#fff';
  pc.fillRect(0, 0, W, H);
  pc.filter = 'none';
  return p;
}

// ---------- flow lines (hand-drawn watercolor pen) ----------
// Lines run along the outlines of the blobs, burst outward from dense
// centers, and drift in a soft wavy current through the white space.
// Each piece of line takes the ink color of the scene under it.

const D = new Float32Array(LW * LH);
const VX = new Float32Array(LW * LH);
const VY = new Float32Array(LW * LH);
const OG = 5;
const OW = Math.ceil(W / OG), OH = Math.ceil(H / OG);
const occ = new Uint8Array(OW * OH);

function flowField(t) {
  const n = LW * LH;
  for (let i = 0; i < n; i++) {
    let d = 0;
    for (let k = 0; k < fields.length; k++) d += fields[k][i];
    D[i] = d;
  }
  for (let j = 0; j < LH; j++) {
    const jm = Math.max(0, j - 1), jp = Math.min(LH - 1, j + 1);
    for (let i = 0; i < LW; i++) {
      const im = Math.max(0, i - 1), ip = Math.min(LW - 1, i + 1);
      const idx = j * LW + i;
      const gx = (D[j * LW + ip] - D[j * LW + im]) * 0.5;
      const gy = (D[jp * LW + i] - D[jm * LW + i]) * 0.5;
      const mag = Math.hypot(gx, gy);
      const x = i * SC, y = j * SC;
      const th = Math.sin(x * 0.0021 + t * 0.1) * 1.7 + Math.cos(y * 0.0027 - t * 0.08) * 1.4 + Math.sin((x + y) * 0.0011 + t * 0.05) * 1.2;
      let vx = Math.cos(th), vy = Math.sin(th);
      if (mag > 1e-6) {
        const ws = clamp(mag * 30);
        const wr = smooth(0.9, 1.7, D[idx]);
        const tx = -gy / mag, ty = gx / mag;
        const rx = -gx / mag, ry = -gy / mag;
        vx = tx * ws * (1 - wr) + rx * ws * wr * 1.5 + vx * (1 - ws);
        vy = ty * ws * (1 - wr) + ry * ws * wr * 1.5 + vy * (1 - ws);
        const m = Math.hypot(vx, vy) || 1;
        vx /= m;
        vy /= m;
      }
      VX[idx] = vx;
      VY[idx] = vy;
    }
  }
}

function samp(A, x, y) {
  const x0 = Math.max(0, Math.min(LW - 2, Math.floor(x)));
  const y0 = Math.max(0, Math.min(LH - 2, Math.floor(y)));
  const fx = clamp(x - x0), fy = clamp(y - y0);
  const i = y0 * LW + x0;
  return A[i] * (1 - fx) * (1 - fy) + A[i + 1] * fx * (1 - fy) + A[i + LW] * (1 - fx) * fy + A[i + LW + 1] * fx * fy;
}

function coverage(d) {
  if (d <= 0.02) return 0;
  return Math.max(0.24 * smooth(0.03, threshold, d), smooth(threshold - ramp, threshold + ramp, d));
}

// Only the two strongest inks mix (like two pens layered), so colors stay clean.
const _cov = new Float32Array(INKS.length);
function inkColorAt(px, py) {
  const x = px / SC, y = py / SC;
  let tot = 0, k1 = -1, k2 = -1;
  for (let k = 0; k < INKS.length; k++) {
    const a = Math.min(1, coverage(samp(fields[k], x, y)) * 2.2);
    _cov[k] = a;
    tot += a;
    if (a > 0 && (k1 < 0 || a > _cov[k1])) { k2 = k1; k1 = k; } else if (a > 0 && (k2 < 0 || a > _cov[k2])) { k2 = k; }
  }
  let r = 255, g = 255, b = 255;
  for (const k of [k1, k2]) {
    if (k < 0) continue;
    const a = _cov[k] * (k === k2 ? 0.7 : 1);
    const ink = RGB[k];
    r *= 1 - a * (1 - ink[0] / 255);
    g *= 1 - a * (1 - ink[1] / 255);
    b *= 1 - a * (1 - ink[2] / 255);
  }
  return [r, g, b, tot];
}

function traceDir(x, y, dir, outArr) {
  let lx = x / SC, ly = y / SC;
  const step = 1.25;
  for (let s = 0; s < 95; s++) {
    const vx = samp(VX, lx, ly) * dir, vy = samp(VY, lx, ly) * dir;
    lx += vx * step;
    ly += vy * step;
    if (lx < 0 || ly < 0 || lx >= LW - 1 || ly >= LH - 1) break;
    const px = lx * SC, py = ly * SC;
    if (occ[Math.floor(py / OG) * OW + Math.floor(px / OG)]) break;
    outArr.push(px, py);
  }
  return outArr;
}

const lineLayer = document.createElement('canvas');
lineLayer.width = W;
lineLayer.height = H;
const lc = lineLayer.getContext('2d');

const washLayer = document.createElement('canvas');
washLayer.width = W;
washLayer.height = H;
const wc = washLayer.getContext('2d');
let eraser = null;
function makeEraser() {
  const small = document.createElement('canvas');
  small.width = 32;
  small.height = 18;
  const sx = small.getContext('2d');
  const img = sx.createImageData(32, 18);
  const r = rng(seedVal + 77);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = Math.round(255 * clamp((r() - 0.3) * 1.8));
  }
  sx.putImageData(img, 0, 0);
  const big = document.createElement('canvas');
  big.width = Math.round(W * 1.5);
  big.height = Math.round(H * 1.5);
  const bx = big.getContext('2d');
  bx.imageSmoothingQuality = 'high';
  bx.filter = 'blur(40px)';
  bx.drawImage(small, -60, -60, big.width + 120, big.height + 120);
  return big;
}

function drawLines(t, I) {
  flowField(t);
  occ.fill(0);

  // 1. Watercolor wash, only inside shapes so open areas stay white,
  //    with drifting patches that wash it away.
  inkUp(0, I, true);
  cc.globalCompositeOperation = 'source-over';
  cc.globalAlpha = 1;
  cc.filter = 'none';
  cc.fillStyle = '#fff';
  cc.fillRect(0, 0, W, H);
  wc.globalCompositeOperation = 'source-over';
  wc.globalAlpha = 1;
  wc.filter = 'none';
  wc.fillStyle = '#fff';
  wc.fillRect(0, 0, W, H);
  wc.globalCompositeOperation = 'multiply';
  wc.filter = 'blur(14px)';
  wc.globalAlpha = 0.24;
  for (const ic of inkCanvases) wc.drawImage(ic, 0, 0, W, H);
  wc.filter = 'none';
  wc.globalAlpha = 0.07;
  for (const ic of inkCanvases) wc.drawImage(ic, 0, 0, W, H);
  if (!eraser) eraser = makeEraser();
  wc.globalCompositeOperation = 'source-over';
  wc.globalAlpha = 0.9;
  wc.drawImage(eraser, -W * 0.25 + Math.sin(t * 0.07) * W * 0.2, -H * 0.25 + Math.cos(t * 0.05) * H * 0.2);
  wc.globalAlpha = 1;
  cc.globalCompositeOperation = 'multiply';
  cc.drawImage(washLayer, 0, 0);
  cc.globalCompositeOperation = 'source-over';

  // 2. Pen strokes. Multiply: overlapping ink gets darker.
  lc.globalCompositeOperation = 'source-over';
  lc.clearRect(0, 0, W, H);
  lc.globalCompositeOperation = 'multiply';
  lc.lineCap = 'round';
  lc.lineJoin = 'round';

  const r = rng(seedVal * 31 + 5);
  const seeds = [];
  const sp = 9;
  for (let y = sp / 2; y < H; y += sp) {
    for (let x = sp / 2; x < W; x += sp) seeds.push(x + (r() - 0.5) * sp * 1.4, y + (r() - 0.5) * sp * 1.4);
  }
  for (let i = seeds.length / 2 - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [seeds[2 * i], seeds[2 * j]] = [seeds[2 * j], seeds[2 * i]];
    [seeds[2 * i + 1], seeds[2 * j + 1]] = [seeds[2 * j + 1], seeds[2 * i + 1]];
  }
  const lr = rng(seedVal * 7 + 3);

  let lineNo = 0;
  const pools = [];
  for (let s = 0; s < seeds.length; s += 2) {
    const sx = seeds[s], sy = seeds[s + 1];
    if (occ[Math.floor(sy / OG) * OW + Math.floor(sx / OG)]) continue;
    const back = traceDir(sx, sy, -1, []);
    const pts = [];
    for (let i = back.length - 2; i >= 0; i -= 2) pts.push(back[i], back[i + 1]);
    pts.push(sx, sy);
    traceDir(sx, sy, 1, pts);
    const n = pts.length / 2;
    if (n < 10) continue;
    for (let i = 0; i < pts.length; i += 2) occ[Math.floor(pts[i + 1] / OG) * OW + Math.floor(pts[i] / OG)] = 1;
    lineNo++;
    const accent = lineNo % 23 === 0;
    const pressure = 0.75 + 0.5 * lr();
    const tremorPh = lr() * TAU;
    const liftAt = lr() < 0.35 ? Math.floor(lr() * n) : -1;

    // Hand tremor.
    for (let i = 1; i < n - 1; i++) {
      const dx = pts[2 * i + 2] - pts[2 * i - 2], dy = pts[2 * i + 3] - pts[2 * i - 1];
      const m = Math.hypot(dx, dy) || 1;
      const wob = Math.sin(i * 0.45 + tremorPh) * 0.9 + Math.sin(i * 1.7 + tremorPh * 2) * 0.35;
      pts[2 * i] += (-dy / m) * wob;
      pts[2 * i + 1] += (dx / m) * wob;
    }

    // Pen pressure: taper at both ends.
    let cr = 0, cg = 0, cb = 0, alpha = 0, tot = 0;
    for (let i = 0; i < n - 1; i++) {
      if (i % 5 === 0) {
        [cr, cg, cb, tot] = inkColorAt(pts[2 * i], pts[2 * i + 1]);
        alpha = 0.3 + 0.65 * clamp(tot * 1.4);
        if (tot < 0.04) { cr = 140; cg = 192; cb = 225; alpha = 0.32; }
        if (accent) { cr *= 0.55; cg *= 0.55; cb *= 0.6; alpha = 0.9; }
      }
      if (liftAt >= 0 && i >= liftAt && i < liftAt + 3) continue;
      const u = i / (n - 1);
      const taper = Math.pow(Math.sin(Math.PI * u), 0.55);
      const w = (0.5 + 2.1 * clamp(tot) * (0.9 + 0.1 * I)) * pressure * (0.35 + 0.65 * taper) * (0.85 + 0.3 * Math.sin(i * 0.31 + tremorPh));
      lc.strokeStyle = `rgba(${cr | 0},${cg | 0},${cb | 0},${alpha.toFixed(3)})`;
      lc.lineWidth = w;
      lc.beginPath();
      lc.moveTo(pts[2 * i], pts[2 * i + 1]);
      lc.lineTo(pts[2 * i + 2], pts[2 * i + 3]);
      lc.stroke();
    }

    // Ink pooling.
    const [r0, g0, b0, t0] = inkColorAt(pts[0], pts[1]);
    if (t0 > 0.15 && lr() < 0.22) pools.push(pts[0], pts[1], r0 * 0.85, g0 * 0.85, b0 * 0.85, 0.9 + 1.4 * clamp(t0) * pressure);
    const ex = pts[2 * (n - 1)], ey = pts[2 * (n - 1) + 1];
    const [er, eg, eb, et] = inkColorAt(ex, ey);
    if (et > 0.35) pools.push(ex, ey, er * 0.85, eg * 0.85, eb * 0.85, 2 + 1.6 * clamp(et));
  }
  for (let i = 0; i < pools.length; i += 6) {
    const pr = pools[i + 5];
    const g = lc.createRadialGradient(pools[i] - pr * 0.3, pools[i + 1] - pr * 0.3, 0, pools[i], pools[i + 1], pr);
    g.addColorStop(0, `rgba(${pools[i + 2] | 0},${pools[i + 3] | 0},${pools[i + 4] | 0},0.55)`);
    g.addColorStop(0.75, `rgba(${pools[i + 2] | 0},${pools[i + 3] | 0},${pools[i + 4] | 0},0.85)`);
    g.addColorStop(1, `rgba(${pools[i + 2] | 0},${pools[i + 3] | 0},${pools[i + 4] | 0},0)`);
    lc.fillStyle = g;
    lc.beginPath();
    lc.arc(pools[i], pools[i + 1], pr, 0, TAU);
    lc.fill();
  }
  lc.globalCompositeOperation = 'source-over';

  // 3. Bleed, then crisp strokes on top.
  cc.globalCompositeOperation = 'multiply';
  cc.filter = 'blur(3px)';
  cc.globalAlpha = 0.5;
  cc.drawImage(lineLayer, 0, 0);
  cc.filter = 'none';
  cc.globalAlpha = 1;
  cc.drawImage(lineLayer, 0, 0);
  cc.globalCompositeOperation = 'source-over';
}

// ---------- mirror (kaleidoscope) ----------
// Mirror v: 1 = normal. Each step adds a pair of mirrored slices around the
// center: 2 = left half mirrored onto the right, 3 = four quadrants,
// 4 = six slices, and so on. Every other slice is flipped, so the edges
// always line up. The image zooms just enough that no slice runs off it.

const mirrorSrc = document.createElement('canvas');
mirrorSrc.width = W;
mirrorSrc.height = H;
const ms = mirrorSrc.getContext('2d');

function edgeDist(a) {
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return Math.min(c > 1e-6 ? W / 2 / c : Infinity, s > 1e-6 ? H / 2 / s : Infinity);
}

// Draws one whole-number mirror level of mirrorSrc onto the output.
function drawMirrorLevel(v, alpha) {
  if (v <= 1) {
    out.globalAlpha = alpha;
    out.drawImage(mirrorSrc, 0, 0);
    out.globalAlpha = 1;
    return;
  }
  const N = 2 * (v - 1);
  const cx = W / 2, cy = H / 2, R = Math.hypot(W, H);
  const w = TAU / N;
  const a0 = Math.PI / 2; // source slice starts pointing down, sweeping through the left
  // Zoom needed so the source slice reaches every edge of every target slice.
  let zoom = 1;
  for (let k = 0; k < N; k++) {
    for (let j = 0; j <= 16; j++) {
      const phi = (j / 16) * w;
      const src = k % 2 === 0 ? a0 + phi : a0 + w - phi;
      zoom = Math.max(zoom, edgeDist(a0 + k * w + phi) / edgeDist(src));
    }
  }
  for (let k = 0; k < N; k++) {
    out.save();
    out.globalAlpha = alpha;
    out.beginPath();
    out.moveTo(cx, cy);
    out.arc(cx, cy, R, a0 + k * w - 0.003, a0 + (k + 1) * w + 0.003);
    out.closePath();
    out.clip();
    out.translate(cx, cy);
    if (k % 2 === 0) {
      out.rotate(k * w);
    } else {
      // Reflect across the source slice's starting edge, then turn into place.
      out.rotate((k + 1) * w + a0);
      out.scale(1, -1);
      out.rotate(-a0);
    }
    out.scale(zoom, zoom);
    out.translate(-cx, -cy);
    out.drawImage(mirrorSrc, 0, 0);
    out.restore();
  }
}

// Fractional mirror values (while the slider animates) crossfade between
// the two neighboring levels, so new slices fade in gradually.
function applyMirror(v) {
  if (v <= 1.001) return;
  ms.clearRect(0, 0, W, H);
  ms.drawImage(canvas, 0, 0);
  const lo = Math.floor(v), f = v - lo;
  out.fillStyle = '#fff';
  out.fillRect(0, 0, W, H);
  drawMirrorLevel(lo, 1);
  if (f > 0.001) drawMirrorLevel(lo + 1, f);
}

// ---------- render ----------

function render(f, t, boil = 0) {
  const I = SHARED.intensity(warming);
  const stats = scene(f, t, I);
  if (style === 'lines') drawLines(t, I);
  else printRiso(boil, I);

  // Wiggle (liquid warp, 3-step boil), then crinkled paper.
  out.globalCompositeOperation = 'source-over';
  out.filter = 'none';
  out.fillStyle = '#fff';
  out.fillRect(0, 0, W, H);
  out.filter = `url(#wiggle${((boil % 3) + 3) % 3})`;
  out.drawImage(comp, -W * 0.025, -H * 0.025, W * 1.05, H * 1.05);
  out.filter = 'none';
  applyMirror(mirror);
  if (!paper) paper = makePaper();
  out.globalCompositeOperation = 'multiply';
  out.globalAlpha = 0.55;
  out.drawImage(paper, 0, 0);
  out.globalAlpha = 1;
  out.globalCompositeOperation = 'source-over';
  return stats;
}

const exportPhase = (f) => f * 0.22;
const totalFrames = () => (mode === 'year' ? YEAR_FRAMES : FRAMES);

// ---------- UI ----------

const $ = (id) => document.getElementById(id);
const pad3 = (n) => String(n).padStart(3, '0');

function syncFrameUI() {
  $('frame').max = totalFrames();
  $('frame').value = frame;
  $('frameLabel').textContent = pad3(frame);
}

function readParamsFromURL() {
  const q = new URLSearchParams(location.search);
  if (q.has('warming')) warming = warmTarget = clamp(+q.get('warming') / 100);
  if (q.has('seed')) seedVal = +q.get('seed');
  if (q.has('threshold')) threshold = thresholdTarget = clamp(+q.get('threshold'), 0.15, 1.5);
  if (q.has('ramp')) ramp = rampTarget = clamp(+q.get('ramp'), 0.005, 0.6);
  if (q.has('mirror')) mirror = mirrorTarget = clamp(Math.round(+q.get('mirror')), 1, 12);
  // Flow lines are switched off for now, so it's always riso.
  const m = q.get('season') || q.get('mode');
  if (m && (m === 'year' || ORDER.includes(m))) mode = m;
  if (q.has('frame')) frame = clamp(+q.get('frame'), 1, totalFrames());
}

function hookUI() {
  $('warming').value = Math.round(warming * 100);
  $('warmLabel').textContent = Math.round(warming * 100) + '%';
  $('seed').value = seedVal;
  $('style').value = style;
  $('mirror').value = mirror;
  $('threshold').value = threshold;
  $('thresholdLabel').textContent = threshold.toFixed(2);
  $('ramp').value = ramp;
  $('rampLabel').textContent = ramp.toFixed(2);
  $('mirrorLabel').textContent = mirror;
  $('mode').value = mode;
  syncFrameUI();

  $('play').onclick = () => {
    playing = !playing;
    $('play').textContent = playing ? 'Pause' : 'Play';
  };
  $('frame').oninput = (e) => { frame = +e.target.value; syncFrameUI(); };
  $('mode').onchange = (e) => {
    mode = e.target.value;
    frame = Math.min(frame, totalFrames());
    syncFrameUI();
  };
  $('warming').oninput = (e) => {
    warmTarget = +e.target.value / 100;
    $('warmLabel').textContent = e.target.value + '%';
  };
  $('seed').onchange = (e) => { seedVal = +e.target.value; eraser = null; buildAll(); };
  $('style').onchange = (e) => { style = e.target.value; };
  $('mirror').oninput = (e) => { mirrorTarget = +e.target.value; $('mirrorLabel').textContent = mirrorTarget; };
  $('threshold').oninput = (e) => { thresholdTarget = +e.target.value; $('thresholdLabel').textContent = thresholdTarget.toFixed(2); };
  $('ramp').oninput = (e) => { rampTarget = +e.target.value; $('rampLabel').textContent = rampTarget.toFixed(2); };
  $('pitch').oninput = (e) => { pitch = +e.target.value; $('pitchLabel').textContent = (pitch > 0 ? '+' : '') + pitch + ' st'; };
  $('echo').oninput = (e) => { echoAmt = +e.target.value / 100; $('echoLabel').textContent = e.target.value + '%'; if (audio) audio.setEcho(echoAmt); };
  $('reverb').oninput = (e) => { reverbAmt = +e.target.value / 100; $('reverbLabel').textContent = e.target.value + '%'; if (audio) audio.setReverb(reverbAmt); };
  if ($('stopAll')) $('stopAll').onclick = () => stopAllSounds();
  $('backing').onchange = (e) => setBacking(e.target.checked);
  $('backingVol').oninput = (e) => { backingVol = +e.target.value / 100; if (backingGain) backingGain.gain.setTargetAtTime(backingVol, audio.currentTime, 0.03); };
  $('live').onchange = (e) => { live = e.target.checked; };
  $('exportFrames').onclick = () => exportFrames();
  $('exportData').onclick = () => exportData();
  $('exportSheet').onclick = () => exportSheet();

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === ' ') { e.preventDefault(); $('play').click(); }
    if (e.key === 'ArrowRight') { frame = Math.min(totalFrames(), frame + 1); syncFrameUI(); }
    if (e.key === 'ArrowLeft') { frame = Math.max(1, frame - 1); syncFrameUI(); }
  });
}

function status(msg) { $('status').textContent = msg; }

let exporting = false;
function lockUI(on) {
  exporting = on;
  if (on) {
    // Exports use the slider values exactly, not a halfway animation step.
    warming = warmTarget;
    mirror = mirrorTarget;
    threshold = thresholdTarget;
    ramp = rampTarget;
    if (Math.abs(builtWarming - warming) > 1e-6) buildAll();
  }
  document.querySelectorAll('.controls input, .controls button, .controls select').forEach((el) => { el.disabled = on; });
}

const folderName = () => `${mode}_${style}${mirror > 1 ? `_mirror${mirror}` : ''}/warming_${pad3(Math.round(warming * 100))}`;

async function saveBlob(blob, relPath, downloadName) {
  try {
    const r = await fetch('/save/' + relPath, { method: 'POST', body: blob });
    if (r.ok) return 'server';
  } catch (e) { /* not running under server.py */ }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = downloadName;
  a.click();
  URL.revokeObjectURL(a.href);
  return 'download';
}

const canvasBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));

async function exportFrames() {
  lockUI(true);
  const dir = folderName();
  const n = totalFrames();
  for (let f = 1; f <= n; f++) {
    render(f, exportPhase(f), f % 3);
    await saveBlob(await canvasBlob(canvas), `${dir}/${pad3(f)}.png`, `${pad3(f)}.png`);
    status(`Exported ${f}/${n}`);
  }
  status(`Done: ${n} frames in output/${dir}`);
  lockUI(false);
}

// Per-frame data plus what each season hands to the next.
async function exportData() {
  lockUI(true);
  const I = SHARED.intensity(warming);
  const frames = [];
  const n = totalFrames();
  for (let f = 1; f <= n; f++) frames.push({ frame: f, ...scene(f, exportPhase(f), I) });
  const chain = {};
  for (const name of ORDER) {
    const next = ORDER[(ORDER.indexOf(name) + 1) % ORDER.length];
    chain[name] = { takes: SEASONS[name].takes, gives: SEASONS[name].gives, to: next, handoff: handoffs[name] };
  }
  const data = { mode, warming, seed: seedVal, inks: INKS.map((k) => ({ name: k.name, rgb: k.rgb })), chain, frames };
  await saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${folderName()}/${mode}_output.json`, `${mode}_output.json`);
  status(`Exported ${mode}_output.json`);
  lockUI(false);
}

// Poster: 24 x 36 in at 150 dpi (3600 x 5400 px). A riso title block on top,
// then every frame of the current mode in a 10-column grid.
async function exportPoster(opts = {}) {
  const { mirrorLevel = mirrorTarget, file = 'poster.png' } = opts;
  const keepMirror = mirrorTarget;
  mirrorTarget = mirrorLevel;
  lockUI(true);
  const PW = 3600, PH = 5400, M = 130, GAP = 14, COLS = 10;
  const n = totalFrames();
  const rows = Math.ceil(n / COLS);
  const tw = (PW - 2 * M - (COLS - 1) * GAP) / COLS;
  const th = tw * (H / W);
  const gridH = rows * th + (rows - 1) * GAP;
  const gridTop = PH - M - gridH;

  const poster = document.createElement('canvas');
  poster.width = PW;
  poster.height = PH;
  const pc = poster.getContext('2d');
  pc.fillStyle = '#fbf8f2';
  pc.fillRect(0, 0, PW, PH);

  // Frames.
  for (let f = 1; f <= n; f++) {
    render(f, exportPhase(f), f % 3);
    const i = f - 1;
    const x = M + (i % COLS) * (tw + GAP);
    const y = gridTop + Math.floor(i / COLS) * (th + GAP);
    pc.drawImage(canvas, x, y, tw, th);
    if (f % 20 === 0) status(`Poster ${f}/${n}`);
  }

  // Riso title: the same word printed twice in two inks, slightly off register.
  const ink = (k, a = 1) => `rgba(${INKS[INK[k]].rgb.join(',')},${a})`;
  const titleY = M + 330;
  pc.textBaseline = 'alphabetic';
  pc.font = '900 400px "Helvetica Neue", Helvetica, Arial, sans-serif';
  pc.globalCompositeOperation = 'multiply';
  pc.fillStyle = ink('blue', 0.9);
  pc.fillText('ENDLESS', M + 10, titleY + 10);
  pc.fillStyle = ink('pink', 0.95);
  pc.fillText('ENDLESS', M - 6, titleY);
  pc.globalCompositeOperation = 'source-over';

  // Seasons line, each in its own ink.
  pc.font = '700 64px "Helvetica Neue", Helvetica, Arial, sans-serif';
  let sx = M;
  const seasons = [['Winter', 'Sadie', 'blue'], ['Spring', 'Isabella', 'pink'], ['Summer', 'Antonio', 'yellow'], ['Autumn', 'Sharon', 'orange']];
  for (const [season, who, k] of seasons) {
    const label = `${season} — ${who}`;
    pc.fillStyle = k === 'yellow' ? '#c9a800' : ink(k);
    pc.fillText(label, sx, titleY + 130);
    sx += pc.measureText(label).width + 70;
  }
  pc.fillStyle = '#2b2b2b';
  pc.font = '400 44px "Helvetica Neue", Helvetica, Arial, sans-serif';
  const lines = [
    'Earth System · one year in 220 frames · each season takes one thing from the last and changes it.',
    `Climate warming ${Math.round(warmTarget * 100)}% · mirror ${mirrorLevel} · riso print · NMDE 401 Capstone 1 · Fall 2026`,
  ];
  lines.forEach((l, i) => pc.fillText(l, M, titleY + 215 + i * 62));
  pc.fillStyle = 'rgba(0,0,0,0.25)';
  pc.fillRect(M, gridTop - 40, PW - 2 * M, 3);

  await saveBlob(await canvasBlob(poster), `poster/${file}`, file);
  status('Exported poster');
  mirrorTarget = keepMirror;
  lockUI(false);
}

// Poster draft: every frame in a grid (9 x 25 for a season, 16 x 55 for the year).
async function exportSheet() {
  lockUI(true);
  const n = totalFrames();
  const year = n > FRAMES;
  const cols = year ? 16 : 9, rows = Math.ceil(n / cols);
  const tw = year ? 200 : 320, th = year ? 112 : 180, gap = year ? 6 : 10;
  const sheet = document.createElement('canvas');
  sheet.width = cols * tw + (cols + 1) * gap;
  sheet.height = rows * th + (rows + 1) * gap;
  const sc = sheet.getContext('2d');
  sc.fillStyle = '#fff';
  sc.fillRect(0, 0, sheet.width, sheet.height);
  sc.strokeStyle = '#e4e4e4';
  for (let f = 1; f <= n; f++) {
    render(f, exportPhase(f), f % 3);
    const i = f - 1;
    const x = gap + (i % cols) * (tw + gap);
    const y = gap + Math.floor(i / cols) * (th + gap);
    sc.drawImage(canvas, x, y, tw, th);
    sc.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1);
    if (f % 20 === 0) status(`Contact sheet ${f}/${n}`);
  }
  await saveBlob(await canvasBlob(sheet), `${folderName()}/contact_sheet.png`, 'contact_sheet.png');
  status('Exported contact sheet');
  lockUI(false);
}

// ---------- loop ----------

let last = performance.now();
let playClock = 0;
function tick(now) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); // never negative
  last = now;
  updateKeyLabels();
  if (!exporting) {
    // Ease the climate and mirror values toward their sliders (about a second).
    const ease = 1 - Math.exp(-dt * 3.2);
    if (warming !== warmTarget) {
      warming += (warmTarget - warming) * ease;
      if (Math.abs(warmTarget - warming) < 0.002) warming = warmTarget;
    }
    if (Math.abs(warming - builtWarming) > 0.004 || (warming === warmTarget && warming !== builtWarming)) buildAll();
    if (threshold !== thresholdTarget) {
      threshold += (thresholdTarget - threshold) * ease;
      if (Math.abs(thresholdTarget - threshold) < 0.002) threshold = thresholdTarget;
    }
    if (ramp !== rampTarget) {
      ramp += (rampTarget - ramp) * ease;
      if (Math.abs(rampTarget - ramp) < 0.001) ramp = rampTarget;
    }
    if (mirror !== mirrorTarget) {
      mirror += (mirrorTarget - mirror) * ease;
      if (Math.abs(mirrorTarget - mirror) < 0.01) mirror = mirrorTarget;
    }
    if (live) tLive += dt;
    if (playing) {
      playClock += dt;
      if (playClock >= 1 / 12) {
        playClock = 0;
        frame = frame >= totalFrames() ? 1 : frame + 1;
        syncFrameUI();
      }
    }
    render(frame, live ? tLive : exportPhase(frame), live ? Math.floor(tLive * 6) % 3 : frame % 3);
  }
  requestAnimationFrame(tick);
}

// ---------- MIDI (APC40 mkII, or any MIDI controller) ----------
// The APC40's track faders 1-5 send CC 7 on MIDI channels 1-5. They drive the
// five sliders in page order. Scene launch buttons pick the season and the
// Play button plays/pauses. MIDI Learn can map any other knob/fader/pad.

const MIDI_DEFAULTS = {
  'cc:0:7': 'frame',
  'cc:1:7': 'warming',
  'cc:2:7': 'threshold',
  'cc:3:7': 'ramp',
  'cc:4:7': 'mirror',
  'note:0:82': 'mode=winter',
  'note:0:83': 'mode=spring',
  'note:0:84': 'mode=summer',
  'note:0:85': 'mode=autumn',
  'note:0:86': 'mode=year',
  'note:0:91': 'play',
  'note:0:81': 'stopall', // APC40 Stop All Clips button
  // Clip grid column 1, top to bottom: a drum kit.
  // First knob (top-left track knob; also the first device knob) = pitch.
  'cc:0:48': 'pitch',
  'cc:0:16': 'pitch',
  // Second knob = echo, third knob = reverb.
  'cc:0:49': 'echo',
  'cc:0:17': 'echo',
  'cc:0:50': 'reverb',
  'cc:0:18': 'reverb',
  'note:0:32': '808',
  'note:0:24': 'snare',
  'note:0:16': 'clap',
  'note:0:8': 'hat',
  'note:0:0': 'cowbell',
  // Column 2, top to bottom: Jersey club sounds (synthesized).
  'note:0:33': 'jc-bounce',
  'note:0:25': 'jc-squeak',
  'note:0:17': 'jc-clap',
  'note:0:9': 'jc-hey',
  'note:0:1': 'jc-slide',
  // Column 3, top to bottom: more Jersey club.
  'note:0:34': 'jc-bed',
  'note:0:26': 'jc-whip',
  'note:0:18': 'jc-vox2',
  'note:0:10': 'jc-siren',
  'note:0:2': 'jc-oh',
  // Column 4, top to bottom: dubstep (synthesized).
  'note:0:35': 'ds-wub',
  'note:0:27': 'ds-fastwub',
  'note:0:19': 'ds-yoi',
  'note:0:11': 'ds-screech',
  'note:0:3': 'ds-drop',
  // Column 5, top: car crash and siren.
  'note:0:36': 'fx-crash',
  'note:0:28': 'fx-1240',
  'note:0:20': 'fx-trap',
  'note:0:12': 'fx-f1lthy',
  'note:0:4': 'fx-7901',
  // Column 6, top to bottom.
  'note:0:37': 'fx-sans',
  'note:0:29': 'fx-yoda',
  'note:0:21': 'fx-legodie',
  'note:0:13': 'fx-wow',
  'note:0:5': 'fx-pierre',
  // Column 7, rows 1-3.
  'note:0:38': 'fx-lullaby',
  'note:0:30': 'fx-fnaf',
  'note:0:22': 'fx-yay',
  'note:0:14': 'fx-explode',
  'note:0:6': 'fx-trumpet',
  'note:0:39': 'fx-boing',
  'note:0:31': 'fx-baby',
  'note:0:23': 'fx-tuba',
  'note:0:15': 'fx-wahwah',
};
const DRUMS = ['808', 'snare', 'clap', 'hat', 'cowbell', 'jc-bounce', 'jc-squeak', 'jc-clap', 'jc-hey', 'jc-slide', 'jc-bed', 'jc-whip', 'jc-vox2', 'jc-siren', 'jc-gun2', 'jc-oh', 'ds-wub', 'ds-fastwub', 'ds-yoi', 'ds-screech', 'ds-drop', 'fx-crash', 'fx-1240', 'fx-trap', 'fx-f1lthy', 'fx-7901', 'fx-sans', 'fx-yoda', 'fx-legodie', 'fx-wow', 'fx-pierre', 'fx-lullaby', 'fx-fnaf', 'fx-yay', 'fx-explode', 'fx-trumpet', 'fx-boing', 'fx-baby', 'fx-tuba', 'fx-wahwah'];
const SLIDER_TARGETS = ['frame', 'warming', 'threshold', 'ramp', 'mirror', 'pitch', 'echo', 'reverb'];
let midiMap = { ...MIDI_DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem('endless-midi-map') || 'null');
  if (saved) midiMap = saved;
} catch (e) { /* storage unavailable */ }
for (const [k, d] of Object.entries(MIDI_DEFAULTS)) if ((DRUMS.includes(d) || ['pitch', 'echo', 'reverb'].includes(d)) && !midiMap[k] && !(DRUMS.includes(d) && Object.values(midiMap).includes(d))) midiMap[k] = d;
if (midiMap['note:0:2'] === 'jc-gun2') midiMap['note:0:2'] = 'jc-oh';
if (!Object.values(midiMap).includes('stopall') && !midiMap['note:0:81']) midiMap['note:0:81'] = 'stopall';
for (const k in midiMap) if (midiMap[k] === 'fx-phonk') delete midiMap[k];
let learnPicking = false;
let learnTarget = null;

function saveMidiMap() {
  try { localStorage.setItem('endless-midi-map', JSON.stringify(midiMap)); } catch (e) { /* ignore */ }
}

function midiStatus(msg) {
  const el = $('midiStatus');
  if (el) el.textContent = msg;
}

function midiApply(target, v, press) {
  if (exporting) return;
  if (SLIDER_TARGETS.includes(target)) {
    if (v === null) return;
    const el = $(target);
    const min = +el.min, max = +el.max, step = +el.step || 1;
    el.value = Math.round((min + v * (max - min)) / step) * step;
    el.dispatchEvent(new Event('input'));
    return;
  }
  if (target.startsWith('mode=')) {
    if (!press) return;
    $('mode').value = target.slice(5);
    $('mode').dispatchEvent(new Event('change'));
    return;
  }
  if (target === 'mode') {
    const opts = [...$('mode').options].map((o) => o.value);
    const i = v !== null ? Math.min(opts.length - 1, Math.floor(v * opts.length)) : press ? (opts.indexOf($('mode').value) + 1) % opts.length : -1;
    if (i < 0 || opts[i] === $('mode').value) return;
    $('mode').value = opts[i];
    $('mode').dispatchEvent(new Event('change'));
    return;
  }
  if (target === 'style') {
    const want = v !== null ? (v < 0.5 ? 'lines' : 'riso') : press ? ($('style').value === 'lines' ? 'riso' : 'lines') : null;
    if (!want || want === $('style').value) return;
    $('style').value = want;
    $('style').dispatchEvent(new Event('change'));
    return;
  }
  if (target === 'play' && press) $('play').click();
  if (target === 'stopall' && press) stopAllSounds();
  if (DRUMS.includes(target) && press) playDrum(target);
}

// ---------- 808 kick (Web Audio) ----------
let pitch = 0; // semitones, set by the Pitch slider / first APC40 knob
let echoAmt = 0, reverbAmt = 0; // 0..1, second and third knobs
// A sine drum with a fast pitch drop and a long boomy tail, a little clipped.
let audio = null;
function getAudio() {
  if (!audio) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audio = new AC();
    const shaper = audio.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;
    // Master bus: dry, plus an echo send and a reverb send (knobs 2 and 3).
    const master = audio.createGain();
    master.connect(audio.destination);
    const echoSend = audio.createGain(), delay = audio.createDelay(2), fb = audio.createGain(), echoTone = audio.createBiquadFilter();
    delay.delayTime.value = (60 / 140) * 0.75; // dotted eighth at 140 BPM
    echoTone.type = 'lowpass'; echoTone.frequency.value = 3500;
    master.connect(echoSend); echoSend.connect(delay); delay.connect(echoTone); echoTone.connect(fb); fb.connect(delay);
    echoTone.connect(audio.destination);
    const verbSend = audio.createGain(), verb = audio.createConvolver();
    const len = Math.floor(audio.sampleRate * 2.8), ir = audio.createBuffer(2, len, audio.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    verb.buffer = ir;
    master.connect(verbSend); verbSend.connect(verb); verb.connect(audio.destination);
    audio.master = master;
    audio.setEcho = (v) => { echoSend.gain.setTargetAtTime(v * 0.7, audio.currentTime, 0.03); fb.gain.setTargetAtTime(0.15 + 0.5 * v, audio.currentTime, 0.03); };
    audio.setReverb = (v) => { verbSend.gain.setTargetAtTime(v * 1.2, audio.currentTime, 0.03); };
    audio.setEcho(echoAmt);
    audio.setReverb(reverbAmt);
    shaper.disconnect();
    shaper.connect(master);
    audio.out = shaper;
    // Pitch knob: every sound gets detuned by the current pitch (semitones).
    const mkOsc = audio.createOscillator.bind(audio);
    const mkSrc = audio.createBufferSource.bind(audio);
    audio.createOscillator = () => { const o = mkOsc(); o.detune.value = pitch * 100; return o; };
    audio.createBufferSource = () => { const b = mkSrc(); b.detune.value = pitch * 100; return b; };
    loadSamples(audio);
  }
  if (audio.state === 'suspended') audio.resume();
  return audio;
}
// Browsers only allow sound after the page has been clicked once.
window.addEventListener('pointerdown', () => getAudio(), { once: true });
window.addEventListener('keydown', () => getAudio(), { once: true });

function play808() {
  const ac = getAudio();
  if (!ac) return;
  if (ac.state !== 'running') midiStatus('Click the page once to turn on sound');
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(160, t);
  osc.frequency.exponentialRampToValueAtTime(48, t + 0.09);
  osc.frequency.exponentialRampToValueAtTime(42, t + 1.2);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.9, t + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
  osc.connect(gain).connect(ac.out);
  osc.start(t);
  osc.stop(t + 1.5);
  // Short click for the attack.
  const click = ac.createOscillator();
  const cg = ac.createGain();
  click.type = 'square';
  click.frequency.setValueAtTime(900, t);
  cg.gain.setValueAtTime(0.25, t);
  cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
  click.connect(cg).connect(ac.out);
  click.start(t);
  click.stop(t + 0.02);
}

// Snare, clap, hi-hat and cowbell, in the style of an 808.
let noiseBuf = null;
function noiseSource(ac) {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  return src;
}
function env(ac, t, peak, decay) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  return g;
}
// Jersey club samples from the free BRICK CITY pack (Loop Cult, royalty-free),
// in ../samples/brick-city. If a file can't load, the synth version plays.
const SAMPLE_DIR = '../samples/brick-city/';
const SAMPLE_FILES = {
  'jc-bounce': 'LCBC_drum kits/LCBC_drum kit 02/LCBC_DKit_02_Kick_02.wav',
  'jc-squeak': 'LCBC_drum kits/LCBC_drum kit 02/LCBC_DKit_02_Gun_01.wav',
  'jc-clap': 'LCBC_drum kits/LCBC_drum kit 02/LCBC_DKit_02_Clap_01.wav',
  'jc-hey': 'LCBC_vox loops/LCBC_145_Vox_06.wav',
  'jc-slide': 'LCBC_one shots/LCBC_bass hits/LCBC_Bass_D_Subby.wav',
  'jc-vox2': 'LCBC_vox loops/LCBC_150_Vox_01.wav',
  'jc-siren': 'LCBC_fx loops/LCBC_145_FX_Siern_02.wav',
  'jc-gun2': 'LCBC_drum kits/LCBC_drum kit 05/LCBC_DKit_05_Gun.wav',
  // Real bed squeak recording (Pixabay, royalty-free), trimmed to its loudest squeak on load.
  'jc-bed': '../pixabay/bed-squeak.mp3',
  // Whip crack: your recording (replaces the synth whip).
  'jc-whip': '../pixabay/crack-the-whip.mp3',
  // Column 5, top: car crash and siren (your file).
  'fx-crash': '../pixabay/car-crash-and-siren.mp3',
  // Replaces the synth yoi growl (column 4, row 3).
  'ds-yoi': '../pixabay/ill-kick-your-butt.mp3',
  // Column 5, rows 2-4: producer tags (your files).
  'fx-1240': '../pixabay/1240-via-pavion.mp3',
  'fx-trap': '../pixabay/this-is-trap-music.mp3',
  'fx-f1lthy': '../pixabay/f1lthy-producer-tag.mp3',
  'fx-7901': '../pixabay/extra-7901.mp3', // column 5, bottom (your file tmp_7901)
  // Column 6, top to bottom (your files).
  'fx-sans': '../pixabay/voice_sans.mp3',
  'fx-yoda': '../pixabay/lego-yoda-death-sound-effect.mp3',
  'fx-legodie': '../pixabay/lego-die.mp3',
  'fx-wow': '../pixabay/anime-wow-sound-effect.mp3',
  'fx-pierre': '../pixabay/yo-pierre-or.mp3',
  // Column 7, rows 1-3 (your files).
  'fx-lullaby': '../pixabay/bonnies-lullaby.mp3',
  'fx-fnaf': '../pixabay/five-nights-at-freddys-full-scream-sound_2.mp3',
  'fx-yay': '../pixabay/kids-saying-yay-sound-effect_3.mp3',
  // Column 7 rows 4-5, column 8 row 1 (your files).
  'fx-explode': '../pixabay/capcut-explosion-sound.mp3',
  'fx-trumpet': '../pixabay/goofy-trumpet.mp3',
  'fx-boing': '../pixabay/cartoon-boing_7vRWDlc.mp3',
  // Column 8, rows 2-3 (your files).
  'fx-baby': '../pixabay/mario-paint-baby-noise.mp3',
  'fx-tuba': '../pixabay/tuba_1.mp3',
  'fx-wahwah': '../pixabay/wha-wha1.mp3', // column 8, row 4
  'fx-phonk': '../pixabay/tiki-tiki-phonk.mp3', // column 8, row 5
  'bg-lofi': '../pixabay/lo-fi-drums_65bpm.wav', // backing track (2 bars at 65 BPM)
};
const TRIM = { 'jc-bed': 3 }; // seconds to keep around the loudest moment
const buffers = {};
let samplesLoading = false;
async function loadSamples(ac) {
  if (samplesLoading) return;
  samplesLoading = true;
  await Promise.all(Object.entries(SAMPLE_FILES).map(async ([name, file]) => {
    try {
      const res = await fetch(SAMPLE_DIR + file.split('/').map(encodeURIComponent).join('/'));
      if (!res.ok) throw new Error(res.status);
      const buf = await ac.decodeAudioData(await res.arrayBuffer());
      buffers[name] = TRIM[name] ? trimToLoudest(ac, buf, TRIM[name]) : buf;
    } catch (e) {
      console.warn('Sample failed, using synth for', name, e);
    }
  }));
}
// Cut a long recording down to its loudest stretch (e.g. one bed squeak).
function trimToLoudest(ac, buf, len) {
  const sr = buf.sampleRate, d = buf.getChannelData(0);
  const win = Math.floor(sr * len), hop = Math.floor(sr * 0.01);
  let best = 0, bestE = -1;
  for (let s = 0; s + win < d.length; s += hop) {
    let e = 0;
    for (let i = s; i < s + win; i += 8) e += d[i] * d[i];
    if (e > bestE) { bestE = e; best = s; }
  }
  const start = Math.max(0, best - Math.floor(sr * 0.03));
  const n = Math.min(win, d.length - start);
  const out = ac.createBuffer(buf.numberOfChannels, n, sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c).subarray(start, start + n), dst = out.getChannelData(c);
    dst.set(src);
    const fade = Math.floor(sr * 0.02);
    for (let i = 0; i < fade; i++) { dst[i] *= i / fade; dst[n - 1 - i] *= i / fade; }
  }
  // Normalize so a quiet recording hits as hard as the other pads.
  let peak = 0;
  for (let c = 0; c < out.numberOfChannels; c++) { const d2 = out.getChannelData(c); for (let i = 0; i < d2.length; i++) peak = Math.max(peak, Math.abs(d2[i])); }
  if (peak > 0) for (let c = 0; c < out.numberOfChannels; c++) { const d2 = out.getChannelData(c); for (let i = 0; i < d2.length; i++) d2[i] *= 0.9 / peak; }
  return out;
}

const voices = {};

// Hitting a pad: long sounds (over 1.5 s) toggle, so a second hit cancels
// them; short hits restart so they can be played in rhythm.
const LONG_SOUND = 1.5;
// Hold to sustain: a pad's release function runs when the pad (or button) is let go.
const held = {};
function holdStart(name, release) {
  if (held[name]) held[name]();
  held[name] = release;
}
function holdEnd(name) {
  const r = held[name];
  if (r) { delete held[name]; r(); }
}

function hitVoice(ac, name, t, gain) {
  const v = voices[name];
  if (v && v.playing) {
    try { v.stop(); } catch (e) { /* already ended */ }
    v.playing = false;
    voices[name] = null;
    if (buffers[name].duration > LONG_SOUND) {
      midiStatus(`Stopped: ${LABELS[name] || name}`);
      return null;
    }
  }
  const src = playSample(ac, name, t, gain);
  src.playing = true;
  src.loop = true;                                       // keeps looping while the pad is held
  holdStart(name, () => { src.loop = false; });          // let go: finish this pass and stop
  src.onended = () => { src.playing = false; };
  voices[name] = src;
  return src;
}

// Clip Stop buttons (APC40 mkII: Note 52 on channels 1-8) cut that column's sounds.
function stopColumn(col) {
  let n = 0;
  for (let row = 0; row < 5; row++) {
    const name = midiMap[`note:0:${(4 - row) * 8 + col}`];
    const v = name && voices[name];
    if (v) { try { v.stop(); } catch (e) { /* already ended */ } v.playing = false; voices[name] = null; n++; }
  }
  midiStatus(`Clip Stop ${col + 1}: stopped ${n} sound${n === 1 ? '' : 's'}`);
}

// Stop every pad sound that's playing (the backing track keeps going).
function stopAllSounds() {
  for (const k in voices) {
    const v = voices[k];
    if (v) { try { v.stop(); } catch (e) { /* already ended */ } v.playing = false; }
    voices[k] = null;
  }
  midiStatus('Stopped all sounds');
}
function playSample(ac, name, t, gain = 1) {
  const src = ac.createBufferSource();
  const g = ac.createGain();
  src.buffer = buffers[name];
  g.gain.value = gain;
  src.connect(g).connect(audio.master);
  src.start(t);
  return src;
}

// Synth fallbacks for the Jersey club pads.
function jerseyKick(ac, t, gain = 0.85) {
  const o = ac.createOscillator(), g = env(ac, t, gain, 0.28);
  o.frequency.setValueAtTime(190, t);
  o.frequency.exponentialRampToValueAtTime(52, t + 0.06);
  o.connect(g).connect(ac.out); o.start(t); o.stop(t + 0.3);
  const n = noiseSource(ac), hp = ac.createBiquadFilter(), ng = env(ac, t, 0.3, 0.015);
  hp.type = 'highpass'; hp.frequency.value = 3000;
  n.connect(hp).connect(ng).connect(ac.out); n.start(t); n.stop(t + 0.03);
}
function playJersey(name, ac, t) {
  const beat = 60 / 140; // 140 BPM
  if (buffers[name]) {
    if (name === 'jc-bounce') {
      for (const step of [0, 0.75, 1.5, 2, 2.75, 3.25, 3.5]) playSample(ac, name, t + step * beat * 0.5, 0.9);
    } else {
      // Re-hitting a pad restarts its sound instead of stacking it.
      hitVoice(ac, name, t, name === 'jc-hey' ? 0.8 : 0.95);
    }
    return;
  }
  if (name === 'jc-bounce') {
    // The classic Jersey kick roll: hits on 1, 2&, 3a... squeezed into one bar.
    for (const step of [0, 0.75, 1.5, 2, 2.75, 3.25, 3.5]) jerseyKick(ac, t + step * beat * 0.5, 0.8);
  } else if (name === 'jc-squeak') {
    // Bed squeak: two quick rising-then-falling squeals.
    for (const [dt, f0] of [[0, 1500], [0.17, 1900]]) {
      const o = ac.createOscillator(), bp = ac.createBiquadFilter(), g = env(ac, t + dt, 0.35, 0.13);
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t + dt);
      o.frequency.exponentialRampToValueAtTime(f0 * 1.6, t + dt + 0.04);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.9, t + dt + 0.12);
      bp.type = 'bandpass'; bp.frequency.value = f0 * 1.3; bp.Q.value = 4;
      o.connect(bp).connect(g).connect(ac.out); o.start(t + dt); o.stop(t + dt + 0.15);
    }
  } else if (name === 'jc-clap') {
    // Layered snare + clap with a short tail, played as a quick flam.
    playDrumAt('snare', ac, t);
    playDrumAt('clap', ac, t + 0.012);
    const n = noiseSource(ac), bp = ac.createBiquadFilter(), g = env(ac, t, 0.18, 0.5);
    bp.type = 'bandpass'; bp.frequency.value = 2500; bp.Q.value = 0.6;
    n.connect(bp).connect(g).connect(ac.out); n.start(t); n.stop(t + 0.55);
  } else if (name === 'jc-hey') {
    // Vocal chop "hey": a buzzy voice through vowel formants (e -> i).
    const o = ac.createOscillator(), g = env(ac, t, 0.5, 0.32);
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(240, t);
    o.frequency.exponentialRampToValueAtTime(205, t + 0.3);
    const mix = ac.createGain(); mix.gain.value = 1;
    for (const [f0, f1, q, lvl] of [[530, 300, 8, 1], [1850, 2300, 10, 0.6], [2500, 3000, 12, 0.35]]) {
      const bp = ac.createBiquadFilter(), lg = ac.createGain();
      bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(f0, t);
      bp.frequency.linearRampToValueAtTime(f1, t + 0.25);
      lg.gain.value = lvl * 3;
      o.connect(bp).connect(lg).connect(mix);
    }
    mix.connect(g).connect(ac.out); o.start(t); o.stop(t + 0.35);
  } else if (name === 'jc-bed') {
    // Bed squeak: a creaky metal spring, "eee-eek". A buzzy tone through two
    // tight resonances, swooping up then down, chopped by stick-slip friction.
    for (const [dt, f0, dur] of [[0, 1100, 0.16], [0.19, 1350, 0.2]]) {
      const tt = t + dt;
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 0.8, tt);
      o.frequency.exponentialRampToValueAtTime(f0 * 1.35, tt + dur * 0.45);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.95, tt + dur);
      const fr = ac.createGain(); // friction chatter
      const lfo = ac.createOscillator(), lg = ac.createGain();
      lfo.type = 'square'; lfo.frequency.value = 55; lg.gain.value = 0.5;
      fr.gain.value = 0.5;
      lfo.connect(lg).connect(fr.gain);
      const g = env(ac, tt, 0.5, dur);
      for (const [fq, q] of [[f0 * 1.6, 14], [f0 * 2.7, 18]]) {
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q;
        o.connect(bp).connect(fr);
      }
      fr.connect(g).connect(ac.out);
      const n = noiseSource(ac), nb = ac.createBiquadFilter(), ng = env(ac, tt, 0.12, dur);
      nb.type = 'bandpass'; nb.frequency.value = 3200; nb.Q.value = 3;
      n.connect(nb).connect(ng).connect(ac.out);
      o.start(tt); o.stop(tt + dur + 0.02); lfo.start(tt); lfo.stop(tt + dur + 0.02); n.start(tt); n.stop(tt + dur + 0.02);
    }
  } else if (name === 'jc-oh') {
    // "OHHHH": a long, wobbly hype vocal. Buzzy voice through "o" formants,
    // sliding up into the note, with vibrato, and a breathy layer.
    const dur = 1.1;
    const o = ac.createOscillator(), o2 = ac.createOscillator();
    o.type = 'sawtooth'; o2.type = 'sawtooth'; o2.detune.value += 12;
    for (const osc of [o, o2]) {
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(220, t + 0.12);
      osc.frequency.setValueAtTime(220, t + 0.7);
      osc.frequency.exponentialRampToValueAtTime(175, t + dur);
    }
    const vib = ac.createOscillator(), vg = ac.createGain();
    vib.frequency.value = 5.5; vg.gain.value = 7;
    vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.6, t + 0.06);
    g.gain.setValueAtTime(0.6, t + 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const mix = ac.createGain();
    for (const [f, q, lvl] of [[420, 7, 1.2], [800, 9, 0.8], [2600, 12, 0.25]]) {
      const bp = ac.createBiquadFilter(), lg = ac.createGain();
      bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; lg.gain.value = lvl * 2.5;
      o.connect(bp); o2.connect(bp); bp.connect(lg).connect(mix);
    }
    const n = noiseSource(ac), nb = ac.createBiquadFilter(), ng = ac.createGain();
    nb.type = 'bandpass'; nb.frequency.value = 600; nb.Q.value = 2; ng.gain.value = 0.15;
    n.connect(nb).connect(ng).connect(mix);
    mix.connect(g).connect(ac.out);
    for (const x of [o, o2, vib, n]) { x.start(t); x.stop(t + dur + 0.05); }
  } else if (name === 'jc-whip') {
    // Whip crack: a quick rising whoosh, then a sharp crack with a short tail.
    const w = noiseSource(ac), wb = ac.createBiquadFilter(), wg = env(ac, t, 0.25, 0.13);
    wb.type = 'bandpass'; wb.Q.value = 1.5;
    wb.frequency.setValueAtTime(500, t);
    wb.frequency.exponentialRampToValueAtTime(4000, t + 0.12);
    w.connect(wb).connect(wg).connect(ac.out); w.start(t); w.stop(t + 0.14);
    const ct = t + 0.12;
    const c = noiseSource(ac), hp = ac.createBiquadFilter(), cg = env(ac, ct, 1.0, 0.05);
    hp.type = 'highpass'; hp.frequency.value = 1800;
    c.connect(hp).connect(cg).connect(ac.out); c.start(ct); c.stop(ct + 0.07);
    const k = ac.createOscillator(), kg = env(ac, ct, 0.4, 0.03);
    k.type = 'square'; k.frequency.setValueAtTime(2400, ct); k.frequency.exponentialRampToValueAtTime(600, ct + 0.03);
    k.connect(kg).connect(ac.out); k.start(ct); k.stop(ct + 0.04);
  } else if (name === 'jc-slide') {
    // 808 slide: a sub that glides down an octave.
    const o = ac.createOscillator(), g = env(ac, t, 0.85, 1.1);
    o.frequency.setValueAtTime(98, t);
    o.frequency.exponentialRampToValueAtTime(49, t + 0.45);
    o.connect(g).connect(ac.out); o.start(t); o.stop(t + 1.15);
  }
}
function playDrumAt(name, ac, t) {
  const saved = ac.currentTime;
  if (name === 'snare') {
    const n = noiseSource(ac), hp = ac.createBiquadFilter(), g = env(ac, t, 0.6, 0.22);
    hp.type = 'highpass'; hp.frequency.value = 1200;
    n.connect(hp).connect(g).connect(ac.out); n.start(t); n.stop(t + 0.25);
    const o = ac.createOscillator(), og = env(ac, t, 0.5, 0.12);
    o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.1);
    o.connect(og).connect(ac.out); o.start(t); o.stop(t + 0.15);
  } else if (name === 'clap') {
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.8;
    bp.connect(ac.out);
    for (const [dt, dec] of [[0, 0.02], [0.012, 0.02], [0.024, 0.02], [0.036, 0.22]]) {
      const n = noiseSource(ac), g = env(ac, t + dt, 0.7, dec);
      n.connect(g).connect(bp); n.start(t + dt); n.stop(t + dt + dec + 0.02);
    }
  }
  return saved;
}

// ---------- dubstep (synthesized) ----------
// Wobble: detuned saws + a sub, through a resonant lowpass whose cutoff is
// swept by an LFO. rate = wobbles per second.
function wobble(ac, t, { dur = 1.3, rate = 140 / 60 * 2, note = 43.65, depth = 2400, base = 180, q = 9, shape = 'sine', gain = 0.55 } = {}) {
  const out = ac.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  out.gain.setValueAtTime(gain, t + dur - 0.08);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = q; lp.frequency.value = base + depth / 2;
  const lfo = ac.createOscillator(), lg = ac.createGain();
  lfo.type = shape; lfo.frequency.value = rate; lg.gain.value = depth / 2;
  lfo.connect(lg).connect(lp.frequency);
  const oscs = [];
  for (const [type, mult, det] of [['sawtooth', 1, -12], ['sawtooth', 1, 12], ['square', 2, 0]]) {
    const o = ac.createOscillator();
    o.type = type; o.frequency.value = note * mult; o.detune.value += det;
    o.connect(lp); oscs.push(o);
  }
  const sub = ac.createOscillator();
  sub.frequency.value = note; oscs.push(sub);
  const sg = ac.createGain(); sg.gain.value = 0.6;
  sub.connect(sg).connect(out);
  lp.connect(out);
  out.connect(ac.out);
  for (const o of [...oscs, lfo]) { o.start(t); o.stop(t + dur + 0.02); }
}

function playDubstep(name, ac, t) {
  const bps = 140 / 60;
  if (name === 'ds-wub') {
    wobble(ac, t, { dur: 1.7, rate: bps * 1, note: 43.65 }); // F1, quarter-note wubs
  } else if (name === 'ds-fastwub') {
    wobble(ac, t, { dur: 1.3, rate: bps * 3, note: 49, depth: 2800, shape: 'triangle' }); // triplet stutter
  } else if (name === 'ds-yoi') {
    // "Yoi" growl: a fat saw stack through vowel formants sweeping o -> i.
    const dur = 0.55;
    const g = env(ac, t, 0.6, dur);
    const mix = ac.createGain();
    const oscs = [];
    for (const det of [-15, 0, 15]) {
      const o = ac.createOscillator();
      o.type = 'sawtooth'; o.detune.value += det;
      o.frequency.setValueAtTime(55, t);
      o.frequency.exponentialRampToValueAtTime(82, t + dur * 0.6);
      oscs.push(o);
    }
    for (const [f0, f1, q] of [[400, 300, 6], [800, 2300, 8], [2500, 3000, 10]]) {
      const bp = ac.createBiquadFilter(), lg = ac.createGain();
      bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(f0, t);
      bp.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
      lg.gain.value = 3;
      for (const o of oscs) o.connect(bp);
      bp.connect(lg).connect(mix);
    }
    mix.connect(g).connect(ac.out);
    for (const o of oscs) { o.start(t); o.stop(t + dur + 0.02); }
  } else if (name === 'ds-screech') {
    // Screech: a bright metallic lead that shrieks up and wobbles fast.
    const dur = 0.7;
    const g = env(ac, t, 0.32, dur);
    const hp = ac.createBiquadFilter(), pk = ac.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 600;
    pk.type = 'peaking'; pk.frequency.value = 2800; pk.Q.value = 6; pk.gain.value = 14;
    const vib = ac.createOscillator(), vg = ac.createGain();
    vib.frequency.value = 18; vg.gain.value = 60;
    vib.connect(vg);
    const oscs = [];
    for (const [type, det] of [['sawtooth', -20], ['square', 20], ['sawtooth', 700]]) {
      const o = ac.createOscillator();
      o.type = type; o.detune.value += det;
      o.frequency.setValueAtTime(330, t);
      o.frequency.exponentialRampToValueAtTime(880, t + 0.15);
      o.frequency.exponentialRampToValueAtTime(620, t + dur);
      vg.connect(o.frequency);
      o.connect(hp); oscs.push(o);
    }
    hp.connect(pk).connect(g).connect(ac.out);
    for (const o of [...oscs, vib]) { o.start(t); o.stop(t + dur + 0.02); }
  } else if (name === 'ds-drop') {
    // Sub drop: a deep sine falling for two seconds, with a hit on top.
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 2);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.01);
    g.gain.setValueAtTime(0.9, t + 1.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
    o.connect(g).connect(ac.out); o.start(t); o.stop(t + 2.15);
    jerseyKick(ac, t, 0.9);
    const n = noiseSource(ac), bp = ac.createBiquadFilter(), ng = env(ac, t, 0.4, 0.5);
    bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.7;
    n.connect(bp).connect(ng).connect(ac.out); n.start(t); n.stop(t + 0.55);
  }
}

// Backing track: a lofi hi-hat loop, synthesized once (2 bars at 80 BPM,
// swung 16ths, soft uneven hats, an open hat, dusty lowpass, vinyl crackle).
let hatLoop = null;
async function makeHatLoop(ac) {
  const bpm = 80, beat = 60 / bpm, len = beat * 8, sr = ac.sampleRate;
  const off = new OfflineAudioContext(2, Math.ceil(len * sr), sr);
  const nb = off.createBuffer(1, sr, sr), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const dust = off.createBiquadFilter(); dust.type = 'lowpass'; dust.frequency.value = 6500;
  dust.connect(off.destination);
  const r = rng(808);
  const hat = (t, vel, open) => {
    const src = off.createBufferSource(); src.buffer = nb;
    const hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const bp = off.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 9500; bp.Q.value = 0.8;
    const g = off.createGain(), dec = open ? 0.28 : 0.035 + r() * 0.02;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    src.connect(hp).connect(bp).connect(g).connect(dust);
    src.start(t, r() * 0.5); src.stop(t + dec + 0.02);
  };
  for (let step = 0; step < 32; step++) {
    const swing = step % 2 ? beat / 4 * 0.18 : 0;        // late off-beats = swing
    const t = step * beat / 4 + swing + (r() - 0.5) * 0.008;
    const onBeat = step % 4 === 0, offBeat = step % 4 === 2;
    if (step % 16 === 14) { hat(t, 0.32, true); continue; }   // open hat on the "and" of 4
    if (onBeat) hat(t, 0.42 + r() * 0.08, false);
    else if (offBeat) hat(t, 0.3 + r() * 0.08, false);
    else if (r() < 0.7) hat(t, 0.1 + r() * 0.1, false);       // ghost notes
  }
  // Vinyl crackle.
  const cb = off.createBuffer(1, Math.ceil(len * sr), sr), cd = cb.getChannelData(0);
  for (let i = 0; i < cd.length; i++) cd[i] = (r() < 0.0006 ? (r() * 2 - 1) * 0.5 : 0) + (r() * 2 - 1) * 0.006;
  const cs = off.createBufferSource(); cs.buffer = cb;
  const cl = off.createBiquadFilter(); cl.type = 'bandpass'; cl.frequency.value = 2500; cl.Q.value = 0.6;
  cs.connect(cl).connect(off.destination); cs.start(0);
  return off.startRendering();
}

// Backing track switch (now the lofi hi-hat loop).
let backing = null, backingGain = null, backingVol = 0.7;
function setBacking(on) {
  const ac = getAudio();
  if (!ac) return;
  if (backing) { try { backing.stop(); } catch (e) { /* already stopped */ } backing = null; }
  if (!on) return;
  if (!buffers['bg-lofi']) {
    midiStatus('Backing track still loading…');
    setTimeout(() => { if ($('backing').checked) setBacking(true); }, 500);
    return;
  }
  backing = ac.createBufferSource();
  backingGain = ac.createGain();
  backing.buffer = buffers['bg-lofi'];
  backing.loop = true;
  backingGain.gain.value = backingVol;
  backing.connect(backingGain).connect(audio.master);
  backing.start();
}

// ---------- synthwave chord pads ----------
// The first 10 pads (columns 1-2, top to bottom) play dissonant synthwave
// chords. The key follows the season on screen.
const CHORD_PADS = ['808', 'snare', 'clap', 'hat', 'cowbell', 'jc-bounce', 'jc-squeak', 'jc-clap', 'jc-hey', 'jc-slide'];
const KEYS = {
  winter: { name: 'A minor', root: 45, scale: [0, 2, 3, 5, 7, 8, 10] },      // aeolian
  spring: { name: 'D7 (D mixolydian)', root: 50, scale: [0, 2, 4, 5, 7, 9, 10] }, // home chord = D7/D9
  summer: { name: 'C major', root: 48, scale: [0, 2, 4, 5, 7, 9, 11] },      // ionian
  autumn: { name: 'G dorian', root: 43, scale: [0, 2, 3, 5, 7, 9, 10] },     // bittersweet minor
};
// Scale degree each pad plays, and the octave it sits in.
const PAD_DEGREES = [[0, 0], [5, -1], [3, 0], [4, 0], [6, -1], [1, 0], [2, 0], [0, 1], [5, 0], [3, 1]];

function chordNotes(key, deg, oct, padIndex) {
  const sc = key.scale;
  const note = (d) => key.root + 12 * (oct + Math.floor(d / 7)) + sc[((d % 7) + 7) % 7];
  const notes = [note(deg), note(deg + 2), note(deg + 4), note(deg + 6), note(deg + 8)]; // 1 3 5 7 9
  if (padIndex % 2) notes.push(note(deg + 10));   // 11th: rubs against the 3rd
  notes.unshift(note(deg) - 12);                   // bass note
  return notes;
}

function playChord(name) {
  const ac = getAudio();
  if (!ac) return;
  if (ac.state !== 'running') midiStatus('Click the page once to turn on sound');
  const i = CHORD_PADS.indexOf(name);
  const key = KEYS[currentSeason()] || KEYS.winter;
  const [deg, oct] = PAD_DEGREES[i];
  const notes = chordNotes(key, deg, oct, i);
  synthChord(ac, notes, name);
  midiStatus(`Chord ${i + 1} · ${key.name}`);
}

// One synthwave chord voice: detuned saws + square bass, filter swell,
// sustains until holdEnd(holdName).
function synthChord(ac, notes, holdName) {
  const t = ac.currentTime, MAX = 30; // sustains while held (up to 30 s)
  const bus = ac.createGain();
  bus.gain.setValueAtTime(0.0001, t);
  bus.gain.exponentialRampToValueAtTime(0.5, t + 0.04);
  bus.gain.exponentialRampToValueAtTime(0.36, t + 0.6);           // settle into the sustain
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 4;
  lp.frequency.setValueAtTime(350, t);
  lp.frequency.exponentialRampToValueAtTime(2600, t + 0.25);   // filter swell
  lp.frequency.exponentialRampToValueAtTime(1100, t + 1.2);
  lp.connect(bus).connect(ac.out);
  const oscs = [];
  notes.forEach((m, n) => {
    const f = 440 * Math.pow(2, (m - 69) / 12);
    for (const det of n === 0 ? [0] : [-9, 9]) {          // detuned saws, like a chorus
      const o = ac.createOscillator();
      o.type = n === 0 ? 'square' : 'sawtooth';
      o.frequency.value = f;
      o.detune.value += det;
      const g = ac.createGain();
      g.gain.value = n === 0 ? 0.14 : 0.085;
      o.connect(g).connect(lp);
      oscs.push(o);
    }
  });
  for (const o of oscs) { o.start(t); o.stop(t + MAX); }
  // Release: a quick tap rings out naturally; letting go of a hold fades fast.
  const release = () => {
    const now = ac.currentTime, held = now - t;
    const tail = held < 0.35 ? 1.9 : 0.7;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(Math.max(0.0002, bus.gain.value), now);
    bus.gain.exponentialRampToValueAtTime(0.0001, now + tail);
    lp.frequency.cancelScheduledValues(now);
    lp.frequency.setValueAtTime(lp.frequency.value, now);
    lp.frequency.exponentialRampToValueAtTime(600, now + tail);
    for (const o of oscs) { try { o.stop(now + tail + 0.05); } catch (e) { /* already stopping */ } }
  };
  holdStart(holdName, release);
}

// ---------- chord keys (page): C to B ----------
// Each key plays a chord rooted on its note; the chord type follows the season.
const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const KEY_QUALITY = {
  winter: { name: 'm9', iv: [0, 3, 7, 10, 14] },
  spring: { name: '9', iv: [0, 4, 7, 10, 14] },
  summer: { name: 'maj9♯11', iv: [0, 4, 7, 11, 14, 18] },
  autumn: { name: 'm6/9', iv: [0, 3, 7, 9, 14] },
};
const KEY_COLORS = [
  ['#ff48b0', '#ff6c2f'], ['#ff6c2f', '#ffb000'], ['#ffd400', '#ff8a00'], ['#9be15d', '#00a95c'],
  ['#00c9a7', '#0078bf'], ['#4fb3ff', '#0078bf'], ['#7a6cff', '#0078bf'], ['#b36cff', '#ff48b0'],
  ['#ff7ac8', '#b36cff'], ['#ff48b0', '#ff3d5a'], ['#ff8a5c', '#ff48b0'], ['#ffb000', '#ff48b0'],
];
function playKeyChord(pc) {
  const ac = getAudio();
  if (!ac) return;
  if (ac.state !== 'running') midiStatus('Click the page once to turn on sound');
  const q = KEY_QUALITY[currentSeason()] || KEY_QUALITY.winter;
  const root = 48 + pc;
  const notes = [root - 12, ...q.iv.map((i) => root + i)];
  spawnRadial('key-' + pc);
  synthChord(ac, notes, 'key-' + pc);
  midiStatus(`${NOTE_NAMES[pc]}${q.name}`);
}
let keysSeason = null;
// Computer keyboard, laid out like a piano: A W S E D F T G Y H U J = C … B.
// Hold several at once to stack chords.
const PIANO_KEYS = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j'];
const downKeys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.metaKey || e.ctrlKey) return;
  const pc = PIANO_KEYS.indexOf(e.key.toLowerCase());
  if (pc < 0 || e.repeat || downKeys.has(pc)) return;
  downKeys.add(pc);
  const b = document.querySelectorAll('#keys .key')[pc];
  if (b) b.classList.add('down');
  playKeyChord(pc);
});
window.addEventListener('keyup', (e) => {
  const pc = PIANO_KEYS.indexOf(e.key.toLowerCase());
  if (pc < 0 || !downKeys.has(pc)) return;
  downKeys.delete(pc);
  const b = document.querySelectorAll('#keys .key')[pc];
  if (b) b.classList.remove('down');
  holdEnd('key-' + pc);
});
window.addEventListener('blur', () => { for (const pc of downKeys) holdEnd('key-' + pc); downKeys.clear(); document.querySelectorAll('#keys .key.down').forEach((b) => b.classList.remove('down')); });
function buildKeys() {
  const box = $('keys');
  if (!box) return;
  NOTE_NAMES.forEach((n, pc) => {
    const b = document.createElement('button');
    b.className = 'key';
    b.style.setProperty('--c1', KEY_COLORS[pc][0]);
    b.style.setProperty('--c2', KEY_COLORS[pc][1]);
    b.innerHTML = `<span class="n">${n}</span><span class="q"></span><span class="kb">${PIANO_KEYS[pc].toUpperCase()}</span>`;
    b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); b.classList.add('down'); playKeyChord(pc); };
    b.onpointerup = b.onpointercancel = () => { b.classList.remove('down'); holdEnd('key-' + pc); };
    box.appendChild(b);
  });
  updateKeyLabels();
}
function updateKeyLabels() {
  const s = currentSeason();
  if (s === keysSeason) return;
  keysSeason = s;
  const q = KEY_QUALITY[s] || KEY_QUALITY.winter;
  document.querySelectorAll('#keys .key .q').forEach((el) => { el.textContent = q.name; });
  const k = $('keysKey');
  if (k) k.textContent = `· ${s[0].toUpperCase() + s.slice(1)} — ${q.name} chords`;
}

function playDrum(name) {
  spawnRadial(name);
  if (CHORD_PADS.includes(name)) return playChord(name);
  if (name === '808') return play808();
  if (name.startsWith('fx-')) {
    const ac = getAudio();
    if (!ac) return;
    if (ac.state !== 'running') midiStatus('Click the page once to turn on sound');
    if (!buffers[name]) return midiStatus('Sound still loading…');
    hitVoice(ac, name, ac.currentTime, 0.95);
    return;
  }
  if (name.startsWith('ds-')) {
    const ac = getAudio();
    if (!ac) return;
    if (ac.state !== 'running') midiStatus('Click the page once to turn on sound');
    if (buffers[name]) {
      hitVoice(ac, name, ac.currentTime, 0.95);
      return;
    }
    return playDubstep(name, ac, ac.currentTime);
  }
  if (name.startsWith('jc-')) {
    const ac = getAudio();
    if (!ac) return;
    if (ac.state !== 'running') midiStatus('Click the page once to turn on sound');
    return playJersey(name, ac, ac.currentTime);
  }
  const ac = getAudio();
  if (!ac) return;
  if (ac.state !== 'running') midiStatus('Click the page once to turn on sound');
  const t = ac.currentTime;
  if (name === 'snare') {
    const n = noiseSource(ac), hp = ac.createBiquadFilter(), g = env(ac, t, 0.6, 0.22);
    hp.type = 'highpass'; hp.frequency.value = 1200;
    n.connect(hp).connect(g).connect(ac.out); n.start(t); n.stop(t + 0.25);
    const o = ac.createOscillator(), og = env(ac, t, 0.5, 0.12);
    o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.1);
    o.connect(og).connect(ac.out); o.start(t); o.stop(t + 0.15);
  } else if (name === 'clap') {
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.8;
    bp.connect(ac.out);
    for (const [dt, dec] of [[0, 0.02], [0.012, 0.02], [0.024, 0.02], [0.036, 0.22]]) {
      const n = noiseSource(ac), g = env(ac, t + dt, 0.7, dec);
      n.connect(g).connect(bp); n.start(t + dt); n.stop(t + dt + dec + 0.02);
    }
  } else if (name === 'hat') {
    const n = noiseSource(ac), hp = ac.createBiquadFilter(), g = env(ac, t, 0.35, 0.06);
    hp.type = 'highpass'; hp.frequency.value = 7000;
    n.connect(hp).connect(g).connect(ac.out); n.start(t); n.stop(t + 0.08);
  } else if (name === 'cowbell') {
    const bp = ac.createBiquadFilter(), g = env(ac, t, 0.4, 0.35);
    bp.type = 'bandpass'; bp.frequency.value = 800; bp.Q.value = 2;
    bp.connect(g).connect(ac.out);
    for (const f of [540, 800]) {
      const o = ac.createOscillator();
      o.type = 'square'; o.frequency.value = f;
      o.connect(bp); o.start(t); o.stop(t + 0.4);
    }
  }
}

// Light the APC40 pads that have sounds on them (velocity 21 = green).
let midiOutputs = [];
// APC40 mkII pad colors (velocity): 57 pink, 45 blue, 13 yellow, 9 orange, 21 green.
const ROW_COLORS = [57, 45, 13, 9, 53];
function lightPads() {
  for (const out of midiOutputs) {
    for (let n = 0; n < 40; n++) out.send([0x90, n, ROW_COLORS[4 - Math.floor(n / 8)]]);
    for (const [k, t] of Object.entries(midiMap)) {
      const [type, ch, num] = k.split(':');
      if (type === 'note' && DRUMS.includes(t)) out.send([0x90 + +ch, +num, t.startsWith('fx-') ? 5 : t.startsWith('ds-') ? 45 : t.startsWith('jc-') ? 57 : 21]);
    }
  }
}

// Live MIDI monitor: last messages, and a table of what each control drives.
const midiLog = [];
const LABELS = { stopall: 'Stop all sounds', pitch: 'Pitch', '808': '808 kick', snare: 'Snare', clap: 'Clap', hat: 'Hi-hat', cowbell: 'Cowbell', 'jc-bounce': 'Jersey kick bounce', 'jc-squeak': 'Jersey gunshot', 'jc-clap': 'Jersey clap', 'jc-hey': 'Jersey vocal chop', 'jc-slide': 'Jersey 808 sub', 'jc-bed': 'Bed squeak', 'jc-whip': 'Whip crack', 'jc-vox2': 'Vocal chop 2', 'jc-siren': 'Siren', 'jc-gun2': 'Gunshot 2', 'jc-oh': 'OHHHH', 'ds-wub': 'WUB', 'ds-fastwub': 'Fast wub', 'ds-yoi': "I'll kick your butt", 'ds-screech': 'Screech', 'ds-drop': 'Sub drop', 'fx-crash': 'Car crash + siren', 'fx-1240': '1240 tag', 'fx-trap': 'This is trap music', 'fx-f1lthy': 'F1lthy tag', 'fx-7901': 'Sound 7901', 'fx-sans': 'Sans voice', 'fx-yoda': 'Lego Yoda death', 'fx-legodie': 'Lego die', 'fx-wow': 'Anime wow', 'fx-pierre': 'Yo Pierre', 'fx-lullaby': "Bonnie's lullaby", 'fx-fnaf': "FNAF scream", 'fx-yay': "Kids yay", 'fx-explode': 'Explosion', 'fx-trumpet': 'Goofy trumpet', 'fx-boing': 'Cartoon boing', 'fx-baby': 'Mario Paint baby', 'fx-tuba': 'Tuba', 'fx-wahwah': 'Wah wah', 'fx-phonk': 'Backing track (tiki tiki phonk)', echo: 'Echo', reverb: 'Reverb', frame: 'Frame', warming: 'Climate warming', threshold: 'Threshold', ramp: 'Ramp', mirror: 'Mirror', mode: 'Season', style: 'Style', play: 'Play' };
const label = (t) => (t ? (t.startsWith('mode=') ? `Season: ${t.slice(5)}` : LABELS[t] || t) : '—');
const keyText = (k) => {
  const [type, ch, num] = k.split(':');
  return `Ch ${+ch + 1} · ${type === 'cc' ? 'CC' : 'Note'} ${num}`;
};

function renderMidiMonitor(activeKey) {
  const log = $('midiLog');
  if (log) {
    log.innerHTML = midiLog.map((m) => `<tr><td>${m.time}</td><td>Ch ${m.ch}</td><td>${m.kind} ${m.num}</td><td>${m.val}</td><td>${m.target}</td></tr>`).join('');
  }
  const map = $('midiMapTable');
  if (map) {
    const rows = Object.entries(midiMap).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
    map.innerHTML = rows.map(([k, t]) => `<tr class="${k === activeKey ? 'hot' : ''}"><td>${keyText(k)}</td><td>${label(t)}</td></tr>`).join('');
  }
}

function flash(target) {
  const el = document.querySelector(`[data-midi="${target && target.startsWith('mode=') ? 'mode' : target}"]`);
  if (!el) return;
  el.classList.add('midi-hit');
  clearTimeout(el._flash);
  el._flash = setTimeout(() => el.classList.remove('midi-hit'), 250);
}

function onMidi(e) {
  const [st, d1, d2] = e.data;
  const type = st & 0xf0, ch = st & 0x0f;
  let key, v = null, press = false;
  if (type === 0xb0) { key = `cc:${ch}:${d1}`; v = d2 / 127; }
  else if (type === 0x90 && d2 > 0) { key = `note:${ch}:${d1}`; press = true; }
  else if (type === 0x80 || type === 0x90) { const tg = midiMap[`note:${ch}:${d1}`]; if (tg) holdEnd(tg); return; } // pad let go
  else return;
  if (press && d1 === 52 && ch < 8 && !learnTarget) {
    stopColumn(ch);
    midiLog.unshift({ time: new Date().toLocaleTimeString([], { hour12: false }), ch: ch + 1, kind: 'Note', num: d1, val: d2, target: `Clip Stop ${ch + 1}` });
    midiLog.length = Math.min(midiLog.length, 8);
    renderMidiMonitor(key);
    return;
  }
  midiLog.unshift({
    time: new Date().toLocaleTimeString([], { hour12: false }),
    ch: ch + 1,
    kind: type === 0xb0 ? 'CC' : 'Note',
    num: d1,
    val: d2,
    target: learnTarget ? `learning → ${label(learnTarget)}` : label(midiMap[key]),
  });
  midiLog.length = Math.min(midiLog.length, 8);
  flash(midiMap[key]);
  // Clip grid (APC40 mkII: notes 0-39, bottom row 0-7, top row 32-39).
  if (press && ch === 0 && d1 < 40 && !learnTarget && !midiMap[key]) {
    const col = d1 % 8, row = 4 - Math.floor(d1 / 8);
    triggerPop(col, row);
    if (!midiMap[key]) midiLog[0].target = `${pops[pops.length - 1].kind} (from ${ORDER[(ORDER.indexOf(currentSeason()) + 3) % 4]})`;
  }
  renderMidiMonitor(key);
  if (learnTarget) {
    for (const k in midiMap) if (midiMap[k] === learnTarget && k.split(':')[0] === key.split(':')[0]) delete midiMap[k];
    midiMap[key] = learnTarget;
    saveMidiMap();
    lightPads();
    midiStatus(`Mapped ${keyText(key)} → ${label(learnTarget)}`);
    renderMidiMonitor(key);
    document.querySelectorAll('[data-midi]').forEach((el) => el.classList.remove('learning'));
    learnTarget = null;
    return;
  }
  const target = midiMap[key];
  if (target) midiApply(target, v, press);
  else if (!(press && ch === 0 && d1 < 40)) midiStatus(`Unmapped: ${keyText(key)} (use MIDI Learn)`);
}

async function initMidi() {
  // MIDI Learn: click Learn, click a control, then move a knob/fader or hit a pad.
  $('midiLearn').onclick = () => {
    learnPicking = !learnPicking;
    learnTarget = null;
    document.body.classList.toggle('picking', learnPicking);
    midiStatus(learnPicking ? 'Click a control to map…' : '');
  };
  const holdButton = (b, d) => {
    if (!b) return;
    b.onclick = null;
    b.onpointerdown = (e) => { if (learnPicking) return; b.setPointerCapture(e.pointerId); playDrum(d); };
    b.onpointerup = b.onpointercancel = () => holdEnd(d);
  };
  holdButton($('kick808'), '808');
  CHORD_PADS.forEach((n, i) => { const b = n === '808' ? $('kick808') : $('drum-' + n); if (b) b.textContent = `Chord ${i + 1}`; });
  for (const d of DRUMS.slice(1)) holdButton($('drum-' + d), d);
  $('midiReset').onclick = () => {
    midiMap = { ...MIDI_DEFAULTS };
    saveMidiMap();
    midiStatus('MIDI mapping reset to APC40 defaults');
    renderMidiMonitor();
  };
  document.querySelector('.controls').addEventListener('mousedown', (e) => {
    if (!learnPicking) return;
    const el = e.target.closest('[data-midi]');
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    learnPicking = false;
    document.body.classList.remove('picking');
    learnTarget = el.dataset.midi;
    el.classList.add('learning');
    midiStatus(`Now move a control on the APC40 for: ${learnTarget}`);
  }, true);

  renderMidiMonitor();
  if (!navigator.requestMIDIAccess) {
    midiStatus('MIDI: not supported here (open in Chrome)');
    return;
  }
  try {
    const access = await navigator.requestMIDIAccess();
    const hook = () => {
      const names = [];
      for (const input of access.inputs.values()) {
        input.onmidimessage = onMidi;
        names.push(input.name);
      }
      midiOutputs = [...access.outputs.values()].filter((o) => /apc/i.test(o.name));
      lightPads();
      midiStatus(names.length ? `MIDI: ${names.join(', ')}` : 'MIDI: no device found');
    };
    hook();
    access.onstatechange = hook;
  } catch (err) {
    midiStatus('MIDI: permission blocked (open in Chrome and allow MIDI)');
  }
}

function start() {
  buildKeys();
  CHORD_PADS.forEach((n, i) => { LABELS[n] = `Chord ${i + 1}`; });
  readParamsFromURL();
  hookUI();
  buildAll();
  initMidi();
  requestAnimationFrame(tick);
}
