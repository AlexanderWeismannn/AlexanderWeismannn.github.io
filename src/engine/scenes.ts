import * as THREE from 'three';
import { HEX, INK, PAPER } from './palette';

/**
 * Looping block formations, one per story section.
 * Every scene places the same N blocks, so the engine can morph any scene into any other.
 * Units: one block is 1 unit wide. `radius` is the rough extent; the engine scales it to fit the screen.
 */
export const N = 240;

/** Video / screen grid. GX * GY must equal N. */
export const GX = 20;
export const GY = 12;

export type SceneKind = 'drift' | 'helix' | 'wave' | 'enso' | 'flow' | 'screen' | 'gap';

export interface Pose {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  s: number;
  c: THREE.Color;
}

export interface SceneCtx {
  /** Seconds; loops read it modulo their own period. */
  t: number;
  /** GX * GY RGBA pixels of the section's video, or null. */
  pixels: Uint8ClampedArray | null;
  /** 0 → blocks, 1 → the full video plane has replaced them (screen scene only). */
  develop: number;
}

export interface Scene {
  radius: number;
  sample(i: number, ctx: SceneCtx, o: Pose): void;
}

export const newPose = (): Pose => ({
  p: new THREE.Vector3(),
  q: new THREE.Quaternion(),
  s: 1,
  c: new THREE.Color(),
});

/* ---------- Shared helpers ---------- */

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(1337);
const R1 = Float32Array.from({ length: N }, rnd);
const R2 = Float32Array.from({ length: N }, rnd);
const R3 = Float32Array.from({ length: N }, rnd);
const R4 = Float32Array.from({ length: N }, rnd);
const AXES = Array.from({ length: N }, () =>
  new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
);

const COLS = HEX.map((h) => new THREE.Color(h));
const C_INK = new THREE.Color(INK);
const C_PAPER = new THREE.Color(PAPER);
const TAU = Math.PI * 2;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const qA = new THREE.Quaternion();
const qB = new THREE.Quaternion();
const smooth = THREE.MathUtils.smoothstep;
const fract = (x: number) => x - Math.floor(x);

/** Luminance → palette ramp, so any video prints in the site's inks. Also used by the video plane shader. */
export const RAMP = [C_INK, COLS[5], COLS[0], COLS[2], C_PAPER];
export const RAMP_STOPS = [0, 0.3, 0.55, 0.8, 1];
export function ramp(l: number, out: THREE.Color): THREE.Color {
  for (let k = 1; k < RAMP.length; k++) {
    if (l <= RAMP_STOPS[k] || k === RAMP.length - 1) {
      const f = THREE.MathUtils.clamp((l - RAMP_STOPS[k - 1]) / (RAMP_STOPS[k] - RAMP_STOPS[k - 1]), 0, 1);
      return out.copy(RAMP[k - 1]).lerp(RAMP[k], f);
    }
  }
  return out.copy(C_PAPER);
}

/* ---------- Hero: a loose cloud drifting around the name ---------- */

const DRIFT_HOME = Array.from({ length: N }, (_, i) => {
  // Fibonacci sphere, squashed into a wide ellipsoid, with depth in the radius.
  const y = 1 - (2 * (i + 0.5)) / N;
  const r = Math.sqrt(1 - y * y);
  const th = i * 2.399963;
  const rad = 2.6 + 3.6 * Math.sqrt(R1[i]);
  return new THREE.Vector3(Math.cos(th) * r * rad * 1.05, y * rad * 0.9, Math.sin(th) * r * rad);
});

const drift: Scene = {
  radius: 8,
  sample(i, { t }, o) {
    const ph = R2[i] * TAU;
    o.p.copy(DRIFT_HOME[i]).applyAxisAngle(Y_AXIS, t * 0.06);
    o.p.x += Math.sin(t * 0.4 + ph) * 0.35;
    o.p.y += Math.cos(t * 0.33 + ph * 1.3) * 0.35;
    o.q.setFromAxisAngle(AXES[i], t * (0.15 + 0.35 * R3[i]) + R4[i] * TAU);
    o.s = 0.7 + 0.5 * R1[i];
    o.c.copy(COLS[i % COLS.length]);
  },
};

/* ---------- Origin: two strands (code, art) twisted into one helix ---------- */

const HELIX_H = 11;
const HELIX_TURNS = 1.6;
const STRAND = 80; // blocks per strand; the other N - 2 * STRAND are rungs (2 per rung)

const helix: Scene = {
  radius: 6,
  sample(i, { t }, o) {
    const spin = t * 0.45;
    // The strands breathe apart and together: two disciplines, one thread.
    const R = 1.9 + 0.5 * Math.sin(t * 0.6);
    if (i < STRAND * 2) {
      const strand = i % 2;
      const s = (i >> 1) / (STRAND - 1);
      const th = s * HELIX_TURNS * TAU + spin + strand * Math.PI;
      o.p.set(Math.cos(th) * R, (s - 0.5) * HELIX_H, Math.sin(th) * R);
      o.q.setFromAxisAngle(Y_AXIS, -th);
      o.s = 0.62;
      o.c.copy(COLS[strand ? 4 : 3]);
    } else {
      const r = i - STRAND * 2;
      const rungs = (N - STRAND * 2) / 2;
      const rung = r >> 1;
      const side = r % 2 ? 1 : -1;
      const s = (rung + 0.5) / rungs;
      const th = s * HELIX_TURNS * TAU + spin;
      const d = side * R * 0.42;
      o.p.set(Math.cos(th) * d, (s - 0.5) * HELIX_H, Math.sin(th) * d);
      o.q.setFromAxisAngle(Y_AXIS, -th);
      o.s = 0.42;
      o.c.copy(COLS[2]);
    }
  },
};

/* ---------- Research: a data landscape with a few anomalies rising out of it ---------- */

const WAVE_TILT = 0.8;
const ANOMALIES = new Set([27, 58, 93, 121, 150, 176, 211]);

const wave: Scene = {
  radius: 10.5,
  sample(i, { t }, o) {
    const c = i % GX;
    const r = Math.floor(i / GX);
    const x = (c - (GX - 1) / 2) * 1.05;
    const z = (r - (GY - 1) / 2) * 1.05;
    const h = 1.1 * Math.sin(x * 0.45 + t * 1.2) * Math.cos(z * 0.5 - t * 0.8) + 0.6 * Math.sin((x + z) * 0.3 + t * 0.7);
    o.p.set(x, h, z);
    o.s = 0.9;
    const hn = THREE.MathUtils.clamp((h + 1.7) / 3.4, 0, 1);
    if (hn < 0.5) o.c.copy(COLS[4]).lerp(COLS[3], hn * 2);
    else o.c.copy(COLS[3]).lerp(COLS[2], (hn - 0.5) * 2);
    if (ANOMALIES.has(i)) {
      // Threats: they pulse up out of the field, one after another.
      const a = Math.pow(Math.max(0, Math.sin(t * 0.9 + i * 1.7)), 6);
      o.p.y += 0.4 + a * 3;
      o.c.copy(COLS[0]);
      o.s = 0.9 + a * 0.25;
    }
    // Slow yaw, then tip the field toward the camera so its top shows.
    qA.setFromAxisAngle(Y_AXIS, Math.sin(t * 0.1) * 0.25);
    qB.setFromAxisAngle(X_AXIS, WAVE_TILT);
    qB.multiply(qA);
    o.p.applyQuaternion(qB);
    o.q.copy(qB);
  },
};

/* ---------- Japan: an ensō brush circle that paints itself, with petals falling ---------- */

const ENSO_RING = 180;
const ENSO_R = 4.6;
const ENSO_PERIOD = 10;

const enso: Scene = {
  radius: 6,
  sample(i, { t }, o) {
    if (i < ENSO_RING) {
      const u = i / (ENSO_RING - 1);
      const w = 0.2 + 0.8 * Math.pow(1 - u, 0.7); // brush width: wet start, dry tail
      const th = Math.PI / 2 - u * 1.82 * Math.PI;
      const rho = ENSO_R + (R2[i] - 0.5) * w * 1.3;
      o.p.set(Math.cos(th) * rho, Math.sin(th) * rho, (R3[i] - 0.5) * w * 0.6);
      // Paint 0–22 %, hold, lift off 88–100 %.
      const ph = fract(t / ENSO_PERIOD);
      const painted = smooth(ph / 0.22, u - 0.03, u + 0.01);
      const lifted = smooth(ph, 0.88 + u * 0.08, 0.9 + u * 0.08);
      o.s = (0.32 + 0.4 * w) * painted * (1 - lifted);
      o.q.setFromAxisAngle(Z_AXIS, th + R4[i]);
      // Wet ink at the start of the stroke, drying to lilac and blush at the tail.
      if (u < 0.5) o.c.copy(COLS[5]).lerp(C_INK, 0.45 * (1 - u * 2));
      else o.c.copy(COLS[5]).lerp(COLS[0], (u - 0.5) * 1.4);
      o.p.applyAxisAngle(Y_AXIS, Math.sin(t * 0.25) * 0.3);
    } else {
      const fall = fract(t * 0.05 * (0.6 + R2[i]) + R3[i]);
      o.p.set(
        (R1[i] - 0.5) * 12 + Math.sin(t * 0.8 + R4[i] * TAU) * 0.8,
        6.5 - fall * 13,
        (R4[i] - 0.5) * 5,
      );
      o.q.setFromAxisAngle(AXES[i], t * 0.9 + R1[i] * TAU);
      o.s = 0.3 * smooth(fall, 0, 0.08) * (1 - smooth(fall, 0.9, 1));
      o.c.copy(COLS[0]);
    }
  },
};

/* ---------- Now: three lanes of mail flowing round an infinity loop; stalled ones get healed ---------- */

const LANES = 3;
const LANE_COL = [1, 2, 4];
const lem = (u: number, a: number, out: THREE.Vector3) => {
  const d = 1 + Math.sin(u) ** 2;
  return out.set((a * Math.cos(u)) / d, (a * Math.sin(u) * Math.cos(u)) / d, 0);
};
const tA = new THREE.Vector3();
const tB = new THREE.Vector3();

const flow: Scene = {
  radius: 7,
  sample(i, { t }, o) {
    const lane = i % LANES;
    const j = Math.floor(i / LANES);
    const per = N / LANES;
    const u = fract(j / per + t * 0.045 * (lane === 1 ? 1.15 : 1)) * TAU;
    const a = 6.4 + (lane - 1) * 0.45;
    lem(u, a, o.p);
    lem(u + 0.01, a, tA);
    tB.subVectors(tA, o.p);
    o.p.z = (lane - 1) * 1.1;
    o.q.setFromAxisAngle(Z_AXIS, Math.atan2(tB.y, tB.x));
    o.s = 0.55;
    o.c.copy(COLS[LANE_COL[lane]]);
    // Now and then a block stalls and lifts out of the stream, then gets put back.
    const hp = fract(t * 0.12 + R1[i]);
    if (hp < 0.06) {
      const k = Math.sin((hp / 0.06) * Math.PI);
      o.p.z += k * 1.6;
      o.c.lerp(COLS[0], k);
      o.s *= 1 + 0.3 * k;
    }
    qA.setFromAxisAngle(X_AXIS, -0.35);
    o.p.applyQuaternion(qA);
    o.q.premultiply(qA);
  },
};

/* ---------- Made: a block-pixel screen that plays the section's video ---------- */

const screen: Scene = {
  radius: 10.5,
  sample(i, { t, pixels, develop }, o) {
    const c = i % GX;
    const r = Math.floor(i / GX);
    let l = 0.5;
    if (pixels) {
      const k = i * 4;
      l = (0.299 * pixels[k] + 0.587 * pixels[k + 1] + 0.114 * pixels[k + 2]) / 255;
    }
    // Bright pixels stand proud; the relief flattens as the full video develops.
    const relief = (1 - l) * 1.4 * (1 - develop);
    o.p.set(c - (GX - 1) / 2, (GY - 1) / 2 - r, -relief);
    o.q.setFromAxisAngle(X_AXIS, Math.sin(t * 1.3 + i * 0.37) * 0.06 * (1 - develop));
    o.s = 0.92 * (1 - smooth(develop, 0.55, 1));
    ramp(l, o.c);
  },
};

/* ---------- Contact: a wall with one piece-shaped gap, and the piece that almost fits ---------- */

const WALL_W = 12;
const WALL_H = 9;
// A T-shaped gap at the top of the wall (column, row from the bottom).
const GAP: [number, number][] = [
  [5, 8],
  [6, 8],
  [7, 8],
  [6, 7],
];
const WALL: [number, number][] = [];
for (let r = 0; r < WALL_H; r++) {
  for (let c = 0; c < WALL_W; c++) {
    if (!GAP.some(([gc, gr]) => gc === c && gr === r)) WALL.push([c, r]);
  }
}
const wallX = (c: number) => c - (WALL_W - 1) / 2;
const wallY = (r: number) => r - (WALL_H - 1) / 2;

const gap: Scene = {
  radius: 7.5,
  sample(i, { t }, o) {
    if (i < WALL.length) {
      const [c, r] = WALL[i];
      o.p.set(wallX(c), wallY(r), Math.sin(t * 0.8 + c * 0.4 + r * 0.3) * 0.08);
      o.q.identity();
      o.s = 0.96;
      o.c.copy(COLS[(c * 7 + r * 3 + ((c * r) % 5)) % COLS.length]);
    } else if (i < WALL.length + GAP.length) {
      // The piece approaches its gap and never quite seats: that last move is the visitor's.
      const [c, r] = GAP[i - WALL.length];
      const a = 0.5 - 0.5 * Math.cos(t * 0.7);
      const lift = THREE.MathUtils.lerp(2.6, 0.45, a);
      o.p.set(wallX(c), wallY(r) + lift, THREE.MathUtils.lerp(1.6, 0.25, a));
      qA.setFromAxisAngle(Z_AXIS, (1 - a) * 0.35);
      o.p.sub(tA.set(wallX(6), wallY(8) + lift, 0)).applyQuaternion(qA).add(tA);
      o.q.copy(qA);
      o.s = 0.96;
      o.c.copy(COLS[2]);
    } else {
      // Spare blocks: faint dust far behind the wall.
      const th = R1[i] * TAU + t * 0.04 * (R2[i] - 0.5);
      const rad = 7 + R3[i] * 5;
      o.p.set(Math.cos(th) * rad, Math.sin(th) * rad * 0.6, -8 - R4[i] * 8);
      o.q.setFromAxisAngle(AXES[i], t * 0.2 + R2[i] * TAU);
      o.s = 0.22;
      o.c.copy(COLS[i % COLS.length]);
    }
  },
};

export const SCENES: Record<SceneKind, Scene> = { drift, helix, wave, enso, flow, screen, gap };

export const isSceneKind = (k: string | undefined): k is SceneKind => !!k && k in SCENES;

/** Per-block stagger (0–1) and burst direction for transitions. */
export const STAGGER = R4;
export const BURST_DIR = Array.from({ length: N }, (_, i) => {
  const v = AXES[(i * 7) % N].clone();
  v.z = Math.abs(v.z) * 1.5 + 0.3; // fly toward the viewer, not away
  return v.normalize().multiplyScalar(1.5 + 2.5 * R1[(i * 13) % N]);
});
export const SPIN_AXIS = AXES;
