import * as THREE from 'three';
import { BLUES } from './palette';

/**
 * Looping block formations, one per story section.
 * Every scene places the same N blocks, so the engine can morph any scene into any other.
 * Units: one block is 1 unit wide. `radius` is the rough extent; the engine scales it to fit the screen.
 */
export const N = 640; // the contact swarm needs the most (SWARM_COUNT jellies); the hero jellies hide the rest

export type SceneKind = 'jelly' | 'swarm';

export interface Pose {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  s: number;
  c: THREE.Color;
  /** 0–1 bioluminescence: how brightly the block glows in the deep. The engine resets it to 0 before each sample. */
  g: number;
}

export interface SceneCtx {
  /** Seconds; loops read it modulo their own period. */
  t: number;
  /** Set by the engine while the scene swims (see Swimmer); null otherwise. */
  swim: SwimState | null;
  /** Screen width / height. */
  aspect: number;
}

/**
 * A scene whose animals swim from section to section on their own, instead of being morphed.
 * The engine moves each animal toward the next section's place with its strokes, and hands
 * back how each one leans and how fast it moves, so the scene can bend it into the swim.
 */
export interface Swimmer {
  /** Number of animals. */
  count: number;
  /** Block → animal index; -1 for loose blocks (plankton), which stay put in the water. */
  animal: Int8Array;
  /** 0–1 push of animal a at time t: high during a stroke, 0 while it coasts. */
  push(a: number, t: number): number;
}

/** Per-animal swim state, in scene units. */
export interface SwimState {
  /** How each animal leans into its swim (bell first). */
  tilt: THREE.Quaternion[];
  /** Each animal's velocity, scene units per second; tentacles trail against it. */
  vel: THREE.Vector3[];
}

export interface Scene {
  radius: number;
  sample(i: number, ctx: SceneCtx, o: Pose): void;
  /** Present when the scene's animals swim between sections (two sections in a row share the scene). */
  swim?: Swimmer;
  /** Blocks it shows (the first `used`); the rest stay hidden, so the engine skips them while nothing morphs. */
  used?: number;
  /** Fills the whole screen, centred: `radius` maps to half the screen height, and the scene uses ctx.aspect for the width. */
  fill?: boolean;
}

export const newPose = (): Pose => ({
  p: new THREE.Vector3(),
  q: new THREE.Quaternion(),
  s: 1,
  c: new THREE.Color(),
  g: 0,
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

const C_DEEP = new THREE.Color(BLUES.deep);
const C_MID = new THREE.Color(BLUES.mid);
const C_LIGHT = new THREE.Color(BLUES.light);
const C_PALE = new THREE.Color(BLUES.pale);
const TAU = Math.PI * 2;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const qA = new THREE.Quaternion();
const qB = new THREE.Quaternion();
const smooth = THREE.MathUtils.smoothstep;
const fract = (x: number) => x - Math.floor(x);

/* ---------- Shared sea life ---------- */


/** Marine snow: specks drifting slowly upward through the water. */
function snow(i: number, t: number, o: Pose) {
  const rise = fract(t * 0.012 * (0.5 + R2[i]) + R3[i]);
  o.p.set((R1[i] - 0.5) * 18 + Math.sin(t * 0.3 + R4[i] * TAU) * 0.5, -8 + rise * 16, (R4[i] - 0.5) * 8 - 1);
  o.q.setFromAxisAngle(AXES[i], t * 0.3 + R1[i] * TAU);
  o.s = (0.12 + 0.12 * R2[i]) * smooth(rise, 0, 0.1) * (1 - smooth(rise, 0.9, 1));
  o.c.copy(C_LIGHT);
  o.g = 0.1 + 0.15 * R1[i];
}

/** Fill a part table up to N with a filler part, or fail loudly when a scene is over budget. */
function fillParts<P>(name: string, parts: P[], filler: P): P[] {
  if (parts.length > N) throw new Error(`${name} scene needs ${parts.length} blocks, N is ${N}`);
  while (parts.length < N) parts.push(filler);
  return parts;
}

/* ---------- Hero: blocky jellyfish pulsing through open water ---------- */

interface JellyDef {
  /** Centre of the bell rim, in scene units. */
  at: [number, number, number];
  /** Bell radius and height, in blocks. */
  r: number;
  h: number;
  tentacles: number;
  segments: number;
  /** Central oral arms (thicker, slower). */
  arms: number;
  armSegments: number;
  /** Seconds per swim stroke. */
  period: number;
  phase: number;
}

// Laid out after the sketch: a big one, a small flat one up and to the right, a tall one low right.
const JELLY_DEFS: JellyDef[] = [
  { at: [-2.7, 1, 0], r: 3.4, h: 2.9, tentacles: 6, segments: 7, arms: 2, armSegments: 5, period: 3.4, phase: 0 },
  { at: [2.4, 5.4, -3], r: 2.2, h: 1.4, tentacles: 4, segments: 6, arms: 0, armSegments: 0, period: 2.7, phase: 0.37 },
  { at: [4.6, -2.4, 1], r: 2, h: 2.6, tentacles: 4, segments: 6, arms: 0, armSegments: 0, period: 3, phase: 0.71 },
];

const BELL_STEP = 1.1; // block spacing on the bell, along its rings and from ring to ring

/**
 * Bell blocks: rings of blocks stacked up a half-ellipsoid, like an igloo, open underneath.
 * Each block faces outward (yaw only), so the dome stays round and the blocks stay square.
 * Returns [x, y, z, yaw].
 */
function bellBlocks(r: number, h: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  // Approximate the meridian length to choose the number of rings.
  const meridian = (Math.PI / 2) * Math.sqrt((r * r + h * h) / 2);
  let rings = Math.max(2, Math.round(meridian / BELL_STEP));
  // Tall bells need more rings, or a gap opens between the rim and the next ring up.
  while (h * Math.sin(Math.PI / (2 * rings)) > 1) rings++;
  for (let m = 0; m < rings; m++) {
    const phi = (m / rings) * (Math.PI / 2);
    const rho = r * Math.cos(phi);
    const y = h * Math.sin(phi);
    const count = Math.max(1, Math.round((TAU * rho) / BELL_STEP));
    const off = m % 2 ? Math.PI / count : 0; // stagger like bricks
    for (let k = 0; k < count; k++) {
      const th = off + (k / count) * TAU;
      out.push([Math.cos(th) * rho, y, Math.sin(th) * rho, -th]);
    }
  }
  out.push([0, h, 0, 0]); // the cap
  return out;
}

type JellyPart =
  | { kind: 'bell'; j: number; v: [number, number, number, number] }
  | { kind: 'tentacle'; j: number; strand: number; seg: number; arm: boolean }
  | { kind: 'plankton'; hidden: boolean };

const JELLY_PARTS: JellyPart[] = [];
const JELLY_BELLS = JELLY_DEFS.map((d) => bellBlocks(d.r, d.h));
JELLY_DEFS.forEach((d, j) => {
  for (const v of JELLY_BELLS[j]) JELLY_PARTS.push({ kind: 'bell', j, v });
  for (let k = 0; k < d.tentacles; k++)
    for (let seg = 1; seg <= d.segments; seg++) JELLY_PARTS.push({ kind: 'tentacle', j, strand: k, seg, arm: false });
  for (let k = 0; k < d.arms; k++)
    for (let seg = 1; seg <= d.armSegments; seg++) JELLY_PARTS.push({ kind: 'tentacle', j, strand: k, seg, arm: true });
});
const JELLY_SNOW = 240; // blocks up to here that are not jellyfish drift as marine snow; the rest hide
if (JELLY_PARTS.length > JELLY_SNOW) throw new Error(`jelly scene needs ${JELLY_PARTS.length} blocks, only ${JELLY_SNOW} allowed`);
while (JELLY_PARTS.length < N) JELLY_PARTS.push({ kind: 'plankton', hidden: JELLY_PARTS.length >= JELLY_SNOW });

const SEG = 0.62; // tentacle block spacing

const TRAIL = 0.07; // how far tentacles stream behind a swimming jelly, per segment, per unit of speed

/** Swim stroke: a quick contraction (0 → 1), then a slow relax back to 0. */
function stroke(c: number) {
  c = fract(c);
  return c < 0.22 ? Math.sin((c / 0.22) * Math.PI * 0.5) : 1 - smooth(c, 0.22, 0.92);
}

const jFrame = new THREE.Quaternion();
const jBase = new THREE.Vector3();

const jelly: Scene = {
  radius: 8,
  used: JELLY_SNOW,
  swim: {
    count: JELLY_DEFS.length,
    animal: Int8Array.from(JELLY_PARTS, (p) => (p.kind === 'plankton' ? -1 : p.j)),
    // Thrust comes from the contraction: the first part of each stroke.
    push: (a, t) => {
      const c = fract(t / JELLY_DEFS[a].period + JELLY_DEFS[a].phase);
      return c < 0.3 ? Math.sin((c / 0.3) * Math.PI) : 0;
    },
  },
  sample(i, { t, swim }, o) {
    const part = JELLY_PARTS[i];
    if (part.kind === 'plankton') {
      snow(i, t, o);
      if (part.hidden) o.s = 0;
      return;
    }
    const d = JELLY_DEFS[part.j];
    const c = t / d.period + d.phase;
    const k = stroke(c);
    // Each stroke lifts the jelly a little; it sinks back while relaxing. Plus a slow wander.
    const cyc = fract(c);
    const bob = 0.5 * (smooth(cyc, 0, 0.3) - smooth(cyc, 0.3, 1));
    jBase.set(
      d.at[0] + Math.sin(t * 0.11 + d.phase * TAU) * 0.6,
      d.at[1] + bob + Math.sin(t * 0.08 + d.phase * 9) * 0.7,
      d.at[2],
    );
    // Lean into the drift, and turn slowly so the voxel bell reads as 3D.
    qA.setFromAxisAngle(Y_AXIS, t * 0.12 + d.phase * TAU);
    qB.setFromAxisAngle(Z_AXIS, Math.sin(t * 0.17 + d.phase * 5) * 0.14);
    jFrame.copy(qB).multiply(qA);

    if (part.kind === 'bell') {
      const [x, y, z] = part.v;
      const sr = 1 - 0.17 * k; // contract in …
      const sv = 1 + 0.13 * k; // … and up
      o.p.set(x * sr, y * sv, z * sr);
      o.s = 0.98;
      const top = y / d.h;
      o.c.copy(C_LIGHT).lerp(C_MID, smooth(top, 0.1, 0.8));
      // The four-leaf cross on top of the bell (the mark in the sketch).
      if (top > 0.55 && (Math.abs(x) < 1 || Math.abs(z) < 1) && Math.abs(x) + Math.abs(z) < d.r * 0.9) o.c.copy(C_DEEP);
      // In the deep the rim glows, brightest as the bell contracts.
      o.g = (1 - smooth(top, 0, 0.35)) * (0.25 + 0.35 * k);
    } else {
      const { strand, seg, arm } = part;
      const L = arm ? d.armSegments : d.segments;
      const u = seg / L;
      // The stroke travels down the tentacle with a delay.
      const ks = stroke(c - seg * 0.035);
      const th = (strand / (arm ? d.arms : d.tentacles)) * TAU + (arm ? 0.6 : 0.2);
      const rad = (arm ? 0.22 : 0.78) * d.r * (1 - 0.3 * ks) + seg * (arm ? 0.02 : 0.05);
      const sway = arm ? 0.16 : 0.12;
      const wx = Math.sin(t * (arm ? 1.1 : 1.7) - seg * 0.6 + strand * 1.3 + d.phase * 7) * sway * seg;
      const wz = Math.cos(t * (arm ? 0.9 : 1.3) - seg * 0.5 + strand * 2.1) * sway * 0.7 * seg;
      // Tentacles trail behind as the bell pushes up.
      o.p.set(Math.cos(th) * rad + wx, -seg * SEG * (1 + 0.14 * ks) - 0.2, Math.sin(th) * rad + wz);
      o.s = arm ? 0.74 - 0.3 * u : 0.6 - 0.28 * u;
      if (arm) o.c.copy(C_MID).lerp(C_LIGHT, u);
      else o.c.copy(C_LIGHT).lerp(C_PALE, u);
      // The pulse of light runs down the tentacles with the stroke.
      o.g = 0.12 + 0.4 * u * ks;
    }
    o.p.applyQuaternion(jFrame);
    o.q.copy(jFrame);
    if (part.kind === 'bell') o.q.multiply(qA.setFromAxisAngle(Y_AXIS, part.v[3]));
    if (swim) {
      // Lean bell-first into the swim; tentacles stream out behind, the tips furthest.
      const tilt = swim.tilt[part.j];
      o.p.applyQuaternion(tilt);
      o.q.premultiply(tilt);
      if (part.kind === 'tentacle') o.p.addScaledVector(swim.vel[part.j], -TRAIL * part.seg);
    }
    o.p.add(jBase);
  },
};

/* ---------- Contact: an endless stream of small jellyfish rising past the contact details ---------- */

const SWARM_COUNT = 16;
const SWARM_R = 10; // half the screen height in scene units (a fill scene: the engine scales it to the screen)
const SWARM_VIEW = 37; // camera distance in scene units (STORY_DIST / the fill scale), for the perspective spread
const SWARM_MARGIN = 4; // jellies wrap this far past the top and bottom edges, out of sight
const SWARM_CLEAR = 0.46; // near jellies keep out of this share of the half-width, round the centred text
const SWARM_NEAR = -6; // jellies nearer than this z keep out of the clear band; further ones pass faintly behind it
const SWARM_BELL_R = 1.6;
const SWARM_BELL_H = 1.45;
const SWARM_BELL = bellBlocks(SWARM_BELL_R, SWARM_BELL_H);
const SWARM_TENTACLES = 4;
const SWARM_SEGMENTS = 4;

/** Stable 0–1 noise for jelly j on pass n (a new lane each time it wraps, so the stream never repeats). */
const hash = (j: number, n: number) => fract(Math.sin(j * 127.1 + n * 311.7) * 43758.5453);

interface SwarmJelly {
  z: number;
  size: number;
  /** Passes per second. */
  rate: number;
  phase: number;
  period: number;
}
const SWARM: SwarmJelly[] = Array.from({ length: SWARM_COUNT }, (_, j) => {
  const depth = ((j * 7) % SWARM_COUNT) / (SWARM_COUNT - 1); // 0 far … 1 near, spread over the stream
  return {
    z: -13 + 17 * depth,
    size: 0.55 + 0.25 * hash(j, -1),
    rate: (0.04 + 0.03 * depth) * (0.85 + 0.3 * hash(j, -2)), // near ones pass faster (parallax)
    phase: j / SWARM_COUNT + 0.05 * hash(j, -3),
    period: 2.6 + 0.9 * hash(j, -4),
  };
});

type SwarmPart =
  | { k: 'bell'; j: number; v: [number, number, number, number] }
  | { k: 'tentacle'; j: number; strand: number; seg: number }
  | { k: 'snow' };

const SWARM_PARTS = (() => {
  const parts: SwarmPart[] = [];
  for (let j = 0; j < SWARM_COUNT; j++) {
    for (const v of SWARM_BELL) parts.push({ k: 'bell', j, v });
    for (let strand = 0; strand < SWARM_TENTACLES; strand++)
      for (let seg = 1; seg <= SWARM_SEGMENTS; seg++) parts.push({ k: 'tentacle', j, strand, seg });
  }
  return fillParts<SwarmPart>('swarm', parts, { k: 'snow' });
})();

const sFrame = new THREE.Quaternion();

const swarm: Scene = {
  radius: SWARM_R,
  fill: true,
  sample(i, { t, aspect }, o) {
    const part = SWARM_PARTS[i];
    if (part.k === 'snow') {
      snow(i, t, o);
      return;
    }
    const J = SWARM[part.j];
    const u = t * J.rate + J.phase;
    const n = Math.floor(u);
    const f = u - n;
    // Perspective: a far jelly needs a wider and taller lane to cross the whole screen.
    const vis = (SWARM_VIEW - J.z) / SWARM_VIEW;
    const xMax = Math.max(0.5, SWARM_R * aspect - (aspect > 1 ? 2 : 1)) * vis;
    // On a portrait screen the scene's height unit is large next to the width: smaller jellies.
    const size = J.size * Math.min(1, 0.3 + 0.7 * aspect);
    // A new lane on each pass. Near jellies keep clear of the text in the middle (wide screens only).
    const clear = aspect > 1 && J.z > SWARM_NEAR ? SWARM_CLEAR : 0;
    // Golden-ratio lanes spread the jellies evenly across the width, with a little jitter per pass.
    const lane = fract(part.j * 0.618034 + n * 0.381966 + 0.12 * hash(part.j, n));
    const side = lane < 0.5 ? -1 : 1;
    const x = side * xMax * (clear + (1 - clear) * fract(lane * 2));
    const c = t / J.period + J.phase * 7;
    const k = stroke(c);
    const cyc = fract(c);
    const surge = 0.5 * (smooth(cyc, 0, 0.3) - smooth(cyc, 0.3, 1)); // each stroke pushes it up a little
    jBase.set(
      x + Math.sin(t * 0.23 + part.j * 1.7) * 0.6 * vis,
      (-1 + 2 * f) * (SWARM_R + SWARM_MARGIN) * vis + surge,
      J.z,
    );
    qA.setFromAxisAngle(Y_AXIS, t * 0.15 + part.j * 1.3);
    qB.setFromAxisAngle(Z_AXIS, Math.sin(t * 0.21 + part.j) * 0.16);
    sFrame.copy(qB).multiply(qA);

    if (part.k === 'bell') {
      const [bx, by, bz] = part.v;
      const sr = 1 - 0.17 * k;
      const sv = 1 + 0.13 * k;
      o.p.set(bx * sr, by * sv, bz * sr);
      o.s = 0.94;
      const top = by / SWARM_BELL_H;
      o.c.copy(C_LIGHT).lerp(C_MID, smooth(top, 0.1, 0.8));
      o.g = (1 - smooth(top, 0, 0.5)) * (0.3 + 0.4 * k);
    } else {
      const { strand, seg } = part;
      const v = seg / SWARM_SEGMENTS;
      const ks = stroke(c - seg * 0.04);
      const th = (strand / SWARM_TENTACLES) * TAU + 0.4;
      const rad = 0.72 * SWARM_BELL_R * (1 - 0.3 * ks) + seg * 0.05;
      const wx = Math.sin(t * 1.6 - seg * 0.6 + strand * 1.3 + part.j) * 0.14 * seg;
      const wz = Math.cos(t * 1.2 - seg * 0.5 + strand * 2.1) * 0.1 * seg;
      o.p.set(Math.cos(th) * rad + wx, -seg * SEG * (1 + 0.14 * ks) - 0.2, Math.sin(th) * rad + wz);
      o.s = 0.55 - 0.25 * v;
      o.c.copy(C_LIGHT).lerp(C_PALE, v);
      o.g = 0.15 + 0.45 * v * ks;
    }
    o.p.multiplyScalar(size).applyQuaternion(sFrame).add(jBase);
    o.q.copy(sFrame);
    if (part.k === 'bell') o.q.multiply(qA.setFromAxisAngle(Y_AXIS, part.v[3]));
    o.s *= size;
  },
};

export const SCENES: Record<SceneKind, Scene> = { jelly, swarm };

export const isSceneKind = (k: string | undefined): k is SceneKind => !!k && k in SCENES;

/** Per-block stagger (0–1) and burst direction for transitions. */
export const STAGGER = R4;
export const BURST_DIR = Array.from({ length: N }, (_, i) => {
  const v = AXES[(i * 7) % N].clone();
  v.z = Math.abs(v.z) * 1.5 + 0.3; // fly toward the viewer, not away
  return v.normalize().multiplyScalar(1.5 + 2.5 * R1[(i * 13) % N]);
});
export const SPIN_AXIS = AXES;
