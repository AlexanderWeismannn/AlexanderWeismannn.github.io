/**
 * Props: the small block models that sit on the descent line, one per story section.
 * Each one links to its section (see `prop` in src/content/story.ts). The engine draws them
 * in the same scene and print pass as the jellyfish, pinned to their `[data-prop]` slot in the page.
 *
 * A prop is a list of blocks in its own units (it fits inside PROP_RADIUS) and a `place` function that
 * moves each block over time. Colours index HEX (0 navy … 5 pale). `g` is glow: only the deep print shows it.
 * The halftone dot is a few pixels wide, so keep silhouettes bold: small blocks for detail, but shapes
 * that read at a glance.
 */

export type PropKind = 'coral' | 'school' | 'crab' | 'cable' | 'nautilus' | 'sub';

const PROP_KINDS: readonly PropKind[] = ['coral', 'school', 'crab', 'cable', 'nautilus', 'sub'];
export const isPropKind = (k: string | undefined): k is PropKind => PROP_KINDS.includes(k as PropKind);

/** Every prop fits in a sphere of about this radius (prop units); the engine scales it to its slot. */
export const PROP_RADIUS = 3.3;

/** One block of a prop. Only `c` is required; the rest are the prop's own tags. */
export interface PropBlock {
  c: number;
  x?: number;
  y?: number;
  z?: number;
  s?: number;
  g?: number;
  /** Prop-specific tags. */
  f?: number;
  k?: number;
  j?: number;
  side?: number;
  seg?: number;
  packet?: number;
  blade?: number;
  lamp?: number;
  odd?: boolean;
  sway?: boolean;
  /** Nautilus: shell depth (absolute z scale) and tentacle index. */
  deep?: number;
  arm?: number;
  bed?: boolean;
  beam?: boolean;
}

/** Where `place` puts a block: position, turn (Euler XYZ, radians), scale per axis, glow. */
export interface PropOut {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  g: number;
}

export interface Prop {
  blocks: PropBlock[];
  /** Moves the whole prop up (+) or down so it sits centred in its slot. */
  lift: number;
  /** Tips the prop toward the viewer (radians about the screen's x axis), to show a floor or a back. */
  tilt?: number;
  /** The prop's turn about its vertical axis at time t. */
  yaw(t: number): number;
  /** `o` starts at the block's own x/y/z/s/g; move it for time t. */
  place(q: PropBlock, t: number, o: PropOut): void;
}

type V3 = [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * 30 m, Education: a soft coral. Five tall wavy fronds rise from the rock, each bent in an S and
 * swaying with a wave that runs up it, with pale polyps glowing at the tips.
 */
function coral(): Prop {
  const b: PropBlock[] = [];
  for (let x = -4; x <= 4; x++)
    for (let z = -2; z <= 2; z++) {
      const e = (x / 4.4) ** 2 + (z / 2.4) ** 2;
      if (e <= 1) b.push({ x: x * 0.55, y: -2.75 + (1 - e) * 0.25, z: z * 0.55, c: (x + z) % 2 ? 1 : 2, s: 0.55 });
    }
  const FRONDS = 5;
  for (let f = 0; f < FRONDS; f++) {
    const side = f - (FRONDS - 1) / 2;
    const segs = 10 + ((f * 2) % 3); // 10–12: uneven heights
    const z0 = (((f * 2) % 3) - 1) * 0.6;
    const c = f % 2 ? 3 : 2;
    for (let k = 1; k <= segs; k++) {
      const u = k / segs;
      // Spread a little from the rock, and bend in an S that grows from the base.
      const x = side * 0.75 + side * 0.06 * k + Math.sin(k * 0.8 + f * 1.7) * 0.45 * Math.min(1, k / 3);
      const y = -2.45 + k * 0.38;
      const tip = k === segs;
      b.push({ x, y, z: z0, c: tip ? 5 : c, s: tip ? 0.42 : 0.4 - 0.12 * u, g: tip ? 0.4 : 0, sway: true, f, seg: k });
    }
  }
  return {
    blocks: b,
    lift: 0.15,
    tilt: 0.12,
    yaw: (t) => Math.sin(t * 0.3) * 0.5,
    place(q, t, o) {
      if (!q.sway || q.seg === undefined || q.f === undefined) return;
      const w = Math.sin(t * 1.3 - q.seg * 0.55 + q.f * 1.1);
      o.x += w * 0.05 * q.seg;
      o.rz = -w * 0.05 * q.seg * 0.5;
    },
  };
}

/** 200 m, Research: a school of fish circles; one dark fish swims against it, like a threat in the data. */
function school(): Prop {
  const N = 12;
  const ODD = 4;
  // Body, head, tail top, tail bottom, dorsal fin: offset along and up the fish, size per axis, tilt in its plane.
  const PARTS = [
    [0, 0, 1.0, 0.56, 0.42, 0],
    [0.62, -0.02, 0.42, 0.44, 0.36, 0],
    [-0.66, 0.17, 0.4, 0.12, 0.07, 0.65],
    [-0.66, -0.17, 0.4, 0.12, 0.07, -0.65],
    [0.02, 0.36, 0.38, 0.18, 0.07, -0.25],
  ];
  const b: PropBlock[] = [];
  for (let f = 0; f < N; f++) {
    const odd = f === ODD;
    for (let k = 0; k < PARTS.length; k++) b.push({ f, k, odd, c: odd ? 0 : k >= 2 ? 5 : f % 3 ? 4 : 3 });
  }
  return {
    blocks: b,
    lift: 0,
    tilt: 0.25,
    yaw: (t) => 0.3 + Math.sin(t * 0.2) * 0.25,
    place(q, t, o) {
      const f = q.f ?? 0;
      const dir = q.odd ? -1 : 1;
      const size = q.odd ? 1.35 : 1.15;
      const r = q.odd ? 1.3 : 2.1 + 0.3 * Math.sin(f * 2.3);
      const th = (f / N) * Math.PI * 2 + t * 0.5 * dir;
      const y = Math.sin(f * 1.9) * 1.0 + Math.sin(t * 0.9 + f) * 0.1;
      const a = Math.atan2(-Math.cos(th) * dir, -Math.sin(th) * dir); // face along the circle
      const p = PARTS[q.k ?? 0];
      const lx = p[0] * size;
      o.x = r * Math.cos(th) + Math.cos(a) * lx;
      o.y = y + p[1] * size;
      o.z = r * Math.sin(th) - Math.sin(a) * lx;
      o.ry = a + (q.k === 2 || q.k === 3 ? Math.sin(t * 9 + f) * 0.45 : 0);
      o.rz = p[5];
      o.sx = p[2] * size;
      o.sy = p[3] * size;
      o.sz = p[4] * size;
    },
  };
}

/** 700 m, Graduate study: a Japanese spider crab, the long-legged giant of the deep water off Japan. */
function crab(): Prop {
  const b: PropBlock[] = [];
  // Carapace: a low dome, a little longer than wide, with two glowing eyes at the front.
  for (let x = -2; x <= 2; x++)
    for (let z = -2; z <= 2; z++) {
      const e = (x / 2.3) ** 2 + (z / 2.1) ** 2;
      if (e > 1) continue;
      b.push({ x: x * 0.34, y: 0.15, z: z * 0.34 - 0.05, c: 3, s: 0.4 });
      if (e < 0.45) b.push({ x: x * 0.34, y: 0.5, z: z * 0.34 - 0.05, c: 4, s: 0.36 });
    }
  b.push({ x: -0.18, y: 0.55, z: 0.82, c: 5, s: 0.16, g: 0.5 }, { x: 0.18, y: 0.55, z: 0.82, c: 5, s: 0.16, g: 0.5 });
  // Claws: short arms reaching forward and down.
  for (const s of [-1, 1])
    for (let k = 0; k < 5; k++) {
      const [x, y, z] = lerp3([s * 0.42, 0, 0.6], [s * 0.85, -0.65, 1.85], (k + 1) / 5);
      b.push({ x, y, z, c: k === 4 ? 5 : 4, s: k === 4 ? 0.28 : 0.2 });
    }
  // Legs: four a side, each a knee up and a long reach down to the floor (blocks placed in `place`).
  for (const side of [-1, 1])
    for (let k = 0; k < 4; k++) for (let j = 0; j < 9; j++) b.push({ side, k, j, c: j % 3 === 0 ? 5 : 4, s: j === 8 ? 0.18 : 0.22 });
  return {
    blocks: b,
    lift: 0.1,
    tilt: 0.3,
    yaw: (t) => Math.sin(t * 0.25) * 0.45,
    place(q, t, o) {
      const bob = Math.sin(t * 1.6) * 0.05;
      if (q.side === undefined) {
        o.y += bob;
        return;
      }
      const s = q.side;
      const k = q.k ?? 0;
      const j = q.j ?? 0;
      const th = 0.75 - k * 0.45; // front legs reach forward, back legs back
      const d: V3 = [s * Math.cos(th), 0, Math.sin(th)];
      const phase = t * 2.4 + k * Math.PI * 0.5 + (s > 0 ? Math.PI : 0); // alternating gait
      const root: V3 = [s * 0.62, 0.1 + bob, 0.45 - k * 0.32];
      const knee = add(add(root, d, 1.35), [0, 0.85 + Math.max(0, Math.sin(phase)) * 0.25, 0]);
      const foot = add(add(root, d, 2.75 + Math.cos(phase) * 0.1), [0, -1.25, 0]);
      [o.x, o.y, o.z] = j < 4 ? lerp3(root, knee, (j + 1) / 4) : lerp3(knee, foot, (j - 3) / 5);
    },
  };
}

/** 1,500 m, Postilize: a cable on the seabed between two stations; bright packets are pushed along it. */
function cable(): Prop {
  const b: PropBlock[] = [];
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 5; j++)
      b.push({ x: -3 + i * 0.67, y: -0.6 + (((i * 7 + j * 3) % 5) - 2) * 0.03, z: -1.4 + j * 0.7, c: (i * 7 + j * 3) % 4 ? 5 : 4, s: 0.66, bed: true });
  const SEGS = 32;
  for (let i = 0; i < SEGS; i++) b.push({ seg: i / (SEGS - 1), c: 0, s: 0.26 });
  for (const e of [0, 1]) {
    const x = e ? 3.3 : -3.3;
    b.push({ x, y: -0.15, z: 0, c: 1, s: 0.6 }, { x, y: 0.35, z: 0, c: 2, s: 0.32 }, { x, y: 0.7, z: 0, c: 2, s: 0.28 }, { x, y: 1.0, z: 0, c: 5, s: 0.3, lamp: e });
  }
  for (let p = 0; p < 3; p++) b.push({ packet: p, c: 5, s: 1 });
  const path = (s: number): V3 => [-3.2 + 6.4 * s, -0.32, Math.sin(s * Math.PI * 2) * 0.8];
  const SPEED = 0.18;
  return {
    blocks: b,
    lift: 0.1,
    tilt: 0.6,
    yaw: (t) => -0.25 + Math.sin(t * 0.15) * 0.25,
    place(q, t, o) {
      if (q.bed) {
        o.sy = o.sx * 0.35;
      } else if (q.seg !== undefined) {
        [o.x, o.y, o.z] = path(q.seg);
        o.g = 0.05;
      } else if (q.packet !== undefined) {
        const s = (t * SPEED + q.packet / 3) % 1;
        [o.x, o.y, o.z] = path(s);
        o.y += 0.24;
        o.ry = -Math.atan((Math.cos(s * Math.PI * 2) * 0.8 * Math.PI * 2) / 6.4); // along the cable
        o.sx = 0.52;
        o.sy = 0.34;
        o.sz = 0.1;
        o.g = 0.6;
      } else if (q.lamp !== undefined) {
        // The far station lights up as each packet arrives.
        const since = (t * SPEED) % (1 / 3);
        o.g = q.lamp ? 0.2 + 0.6 * Math.exp(-since * 40) : 0.3;
      }
    },
  };
}

/** 3,000 m, Projects: a small submersible with a row of lit portholes, a turning propeller and a headlight. */
function sub(): Prop {
  const b: PropBlock[] = [];
  for (let i = 0; i < 11; i++) {
    const x = -2.1 + i * 0.42;
    const r = 0.82 * Math.sqrt(Math.max(0, 1 - (x / 2.35) ** 2));
    for (const y of [-0.42, 0, 0.42])
      for (const z of [-0.42, 0, 0.42]) {
        if (y * y + z * z > r * r + 0.02) continue;
        if (y === 0 && z === 0 && r > 0.5) continue; // hollow: only the shell shows
        b.push({ x, y, z, c: y > 0 ? 4 : y < 0 ? 3 : 2, s: 0.44 });
      }
  }
  for (const x of [-0.6, 0.15, 0.9]) for (const z of [0.62, -0.62]) b.push({ x, y: 0.06, z, c: 5, s: 0.18, g: 0.55 }); // portholes
  b.push({ x: -0.25, y: 0.75, z: 0, c: 4, s: 0.4 }, { x: 0.18, y: 0.75, z: 0, c: 4, s: 0.4 }, { x: -0.05, y: 1.12, z: 0, c: 3, s: 0.34 }); // tower
  b.push({ x: 0.12, y: 1.42, z: 0, c: 1, s: 0.12 }, { x: 0.26, y: 1.52, z: 0, c: 1, s: 0.12 }); // periscope
  b.push({ x: -2.3, y: 0.48, z: 0, c: 1, s: 0.3 }, { x: -2.3, y: -0.48, z: 0, c: 1, s: 0.3 }, { x: -2.3, y: 0, z: 0.48, c: 1, s: 0.3 }, { x: -2.3, y: 0, z: -0.48, c: 1, s: 0.3 }); // fins
  b.push({ x: -2.6, y: 0, z: 0, c: 0, s: 0.25 }); // hub
  for (let k = 0; k < 4; k++) b.push({ blade: k, c: 0, s: 1 });
  b.push({ x: 2.4, y: 0, z: 0, c: 5, s: 0.26, g: 0.7 }); // headlight
  b.push({ x: 2.85, y: 0, z: 0, c: 5, s: 0.2, g: 0.4, beam: true }, { x: 3.2, y: 0, z: 0, c: 5, s: 0.15, g: 0.25, beam: true });
  return {
    blocks: b,
    lift: -0.1,
    tilt: 0.15,
    yaw: (t) => -0.25 + Math.sin(t * 0.3) * 0.35, // stays side-on, nose toward the text
    place(q, t, o) {
      if (q.blade !== undefined) {
        const a = t * 7 + (q.blade * Math.PI) / 2;
        o.x = -2.68;
        o.y = Math.cos(a) * 0.3;
        o.z = Math.sin(a) * 0.3;
        o.rx = a;
        o.sx = 0.08;
        o.sy = 0.34;
        o.sz = 0.14;
      }
      o.y += Math.sin(t * 0.9) * 0.12;
      if (q.beam) o.g = (q.g ?? 0) * (0.8 + 0.2 * Math.sin(t * 3));
    },
  };
}

/**
 * Nautilus (interfaces): the cut-away chambered shell, design's oldest proportion. A bold wall follows a
 * logarithmic spiral, and curved chamber walls (septa) step out along it, each a little larger than the last;
 * tentacles reach out of the opening toward the text, and it bobs as it jets.
 */
function nautilus(): Prop {
  const B = 0.2; // spiral growth: about 3.5× per turn, as in the real shell
  const TURNS = 2.25;
  const T_MAX = TURNS * Math.PI * 2;
  const A = 2.9 / Math.exp(B * T_MAX); // the opening's outer edge sits 2.9 units from the coil centre
  const rAt = (th: number) => A * Math.exp(B * th);
  const GROW = Math.exp(B * Math.PI * 2);
  // Turn the shell so the opening faces right (+x), a little down.
  const tan = [B * Math.cos(T_MAX) - Math.sin(T_MAX), B * Math.sin(T_MAX) + Math.cos(T_MAX)];
  const turn = -0.35 - Math.atan2(tan[1], tan[0]);
  const spin = (x: number, y: number): [number, number] => [
    x * Math.cos(turn) - y * Math.sin(turn),
    x * Math.sin(turn) + y * Math.cos(turn),
  ];
  const at = (th: number, r: number) => spin(Math.cos(th) * r, Math.sin(th) * r);
  const b: PropBlock[] = [];
  // The wall: one bold line of blocks along the spiral, spaced evenly by arc length, growing with the shell.
  for (let th = 1.2; th <= T_MAX; ) {
    const r = rAt(th);
    const [x, y] = at(th, r);
    b.push({ x, y, z: 0, c: 1, s: Math.min(0.36, 0.1 + 0.11 * r), deep: 0.35 + 0.22 * r });
    th += 0.28 / (r * Math.sqrt(1 + B * B));
  }
  // The septa: curved walls from the whorl before out to the wall, every so often along the spiral.
  for (let th = Math.PI * 2 + 0.5; th <= T_MAX - 1.1; th += 0.5) {
    const ro = rAt(th);
    const ri = ro / GROW;
    const n = Math.max(2, Math.round((ro - ri) / 0.28));
    for (let k = 1; k < n; k++) {
      const u = k / n;
      const rr = ri + (ro - ri) * u;
      const [x, y] = at(th - 0.22 * Math.sin(Math.PI * u), rr); // bowed back, as in the shell
      b.push({ x, y, z: 0, c: 4, s: Math.min(0.24, 0.07 + 0.07 * ro), deep: 0.25 + 0.15 * ro, g: 0.2 });
    }
  }
  // The living chamber, from the last septum to the opening, is full of the animal; a lip closes the opening.
  let lastSeptum = Math.PI * 2 + 0.5;
  while (lastSeptum + 0.5 <= T_MAX - 1.1) lastSeptum += 0.5;
  for (let th = lastSeptum + 0.15; th <= T_MAX; ) {
    const ro = rAt(th);
    const ri = ro / GROW;
    for (let rr = ri + 0.22; rr < ro - 0.15; rr += 0.3) {
      const [x, y] = at(th, rr);
      const band = (rr - ri) / (ro - ri);
      b.push({ x, y, z: -0.05, c: band > 0.45 ? 2 : 3, s: 0.3, deep: 0.5 + 0.2 * ro });
    }
    th += 0.3 / ro;
  }
  {
    const ro = rAt(T_MAX);
    const ri = ro / GROW;
    for (let rr = ri; rr <= ro; rr += 0.26) {
      const [x, y] = at(T_MAX, rr);
      b.push({ x, y, z: 0, c: 1, s: 0.32, deep: 0.9 });
    }
  }
  // The opening and the animal: tentacles from the middle of the opening, an eye and a hood above them.
  const mouthR = (rAt(T_MAX) + rAt(T_MAX) / GROW) / 2;
  const [mx, my] = spin(Math.cos(T_MAX) * mouthR, Math.sin(T_MAX) * mouthR);
  const t0 = Math.atan2(tan[1], tan[0]) + turn; // the way out of the opening
  for (let k = 0; k < 8; k++)
    for (let seg = 1; seg <= 4; seg++) b.push({ x: mx, y: my, c: seg > 2 ? 5 : 3, s: 0.27 - seg * 0.03, arm: k, seg, k: t0, g: 0.15 * seg });
  b.push({ x: mx + Math.cos(t0 + 1.2) * 0.45, y: my + Math.sin(t0 + 1.2) * 0.45, z: 0.55, c: 5, s: 0.22, g: 0.7 }); // eye
  b.push({ x: mx + Math.cos(t0 + 1.6) * 0.6, y: my + Math.sin(t0 + 1.6) * 0.6, z: 0, c: 2, s: 0.4 }); // hood
  return {
    blocks: b,
    lift: 0.2,
    tilt: 0.05,
    yaw: (t) => Math.sin(t * 0.3) * 0.3, // stays side-on, so the spiral reads
    place(q, t, o) {
      if (q.deep) o.sz = q.deep;
      if (q.arm !== undefined && q.seg !== undefined && q.k !== undefined) {
        // Tentacles fan out of the opening and curl, each on its own beat.
        const spread = (q.arm - 3.5) * 0.14;
        const curl = Math.sin(t * 1.6 + q.arm * 0.9) * 0.12 * q.seg;
        const a = q.k + spread + curl;
        o.x = (q.x ?? 0) + Math.cos(a) * 0.32 * q.seg;
        o.y = (q.y ?? 0) + Math.sin(a) * 0.32 * q.seg;
        o.z = (q.arm - 3.5) * 0.12;
      }
      // Jet: a quick push back along the shell every few seconds, then a glide.
      const c = (t / 3.2) % 1;
      const jet = c < 0.15 ? Math.sin((c / 0.15) * Math.PI * 0.5) : 1 - (c - 0.15) / 0.85;
      o.x -= jet * 0.18;
      o.y += Math.sin(t * 0.8) * 0.12;
    },
  };
}

export const PROPS: Record<PropKind, () => Prop> = { coral, school, crab, cable, nautilus, sub };
