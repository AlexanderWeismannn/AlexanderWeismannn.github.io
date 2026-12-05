import * as THREE from 'three';
import { roundedBox } from './geometry';
import { darkAt, deepOf } from './depth';
import { END_BACK, END_CLASS, END_TIME } from './ending';
import { BLUES, GLOW, HEX, PAPER, WATER } from './palette';
import {
  BURST_DIR,
  N,
  SCENES,
  SPIN_AXIS,
  STAGGER,
  isSceneKind,
  newPose,
  type SceneCtx,
  type SceneKind,
  type SwimState,
} from './scenes';
import { BLOCK_FS, BLOCK_VS, BLUR_FS, HALFTONE_FS, PIGMENT_FS, QUAD_VS } from './shaders';
import { PROPS, PROP_RADIUS, isPropKind, type Prop, type PropKind, type PropOut } from './props';

export interface Engine {
  dispose(): void;
}

/* Tuning */
const PARTICLES = N; // every story scene places exactly N blocks (src/engine/scenes.ts)
const STORY_DIST = 30; // story camera distance from the formations
const HALFTONE_CELL = 4.5; // dot pitch in CSS px
// Watercolour under the dots (settings from the wash studies artifact).
const TIDE = 0.5; // tide washes across the page (0 = off)
const TIDE_IN_FROM = 0.3; // seconds after load when the tide washes start to soak in …
const TIDE_IN_TO = 3.2; // … and when they are at full strength (with the blocks' arrival, so nothing pops in)
const WASH = 0.1; // wet wash round the blocks (0 = off, and its passes are skipped)
const WASH_EDGE = 0.4; // pigment pooled at the dried edge of the wash
const WASH_BLEED = 0; // how far the wash spreads past the blocks
const GRAIN = 0.6; // how much the pigment granulates in the paper tooth
// The dive: deeper sections print as light in the dark (DEEP_FROM / DEEP_TO in depth.ts, and the print pass).
const HALO_REACH = 1.6; // extra blur reach of the glow halo in the deep
const PHOTOPHORES = 0.12; // share of blocks that flash now and then in the deep
const MORPH_FROM = 0.2; // share of the scroll between two section centres where the morph starts …
const MORPH_TO = 0.8; // … and ends; outside it the formation holds and loops
const MORPH_STAGGER = 0.55; // 0 = all blocks move together, → 1 = they peel off one by one
const MORPH_BURST = 1; // how far blocks fly out mid-morph (× BURST_DIR)
const MORPH_SPIN = 1; // full turns each block makes in transit
const MORPH_SWELL = 0.35; // halftone dot swell at the middle of a morph
const MORPH_MIS = 3; // extra ink misregistration at the middle of a morph
// Swimming: when two sections in a row share a scene, its animals swim to the new place on their own.
const SWIM_SPEED = 0.3; // top cruising speed, in screen half-widths per second
const SWIM_SLOW = 0.8; // within this many half-widths of its place, an animal slows down …
const SWIM_BRAKE = 3; // … with this much extra drag, so it arrives without overshooting
const SWIM_GRIP = 3; // how hard a stroke changes the speed (per second, at full push)
const SWIM_DRIFT = 0.45; // share of the push kept between strokes: higher glides more evenly between strokes
const SWIM_DRAG = 0.2; // water drag per second while coasting
const SWIM_SETTLE = 0.8; // near its place, the last of the distance closes at this rate per second
const SWIM_LEAN = 0.18; // lean (radians) per scene unit per second of speed …
const SWIM_LEAN_MAX = 0.75; // … up to this
const SWIM_TURN = 1; // how fast (per second) the group turns to face its new place
const SECTION_RISE = 0.12; // story sections sit alternately this share of the screen height above / below the centre
const EDGE_X = 0.94; // the jellyfish stay inside this share of the screen half-width …
const EDGE_Y = 0.9; // … and half-height (measured each frame; the group slides back in)
const TEXT_GAP = 0.04; // … and keep this far (share of the half-width) right of the section's text column
const CHAPTER_SIZE = 0.6; // formations in story sections, as a share of their hero size (the text takes the left)
const MAX_PROP_BLOCKS = 512; // blocks of all props on screen at once (src/engine/props.ts)
const STILL_TIME = 5; // scene clock under prefers-reduced-motion (loops hold on this frame)
const SCROLL_FOLLOW = 2.5; // how fast (per second) the scene follows the scroll; lower is smoother and slower
const EDGE_EASE = 1.5; // how fast (per second) the jellyfish slide back inside the screen edges
const ARRIVE_FROM = 0.2; // seconds after load when the blocks start to gather …
const ARRIVE_TO = 3.2; // … and when they have all reached the first formation
/** Where a block starts on load: below the screen, rising into the first formation along a curve. */
interface Arrival {
  from: THREE.Vector3;
  /** The curve bends toward this offset from the midpoint of the flight. */
  bend: THREE.Vector3;
  axis: THREE.Vector3;
  /** Turns (radians) still to unwind on the way in. */
  angle: number;
  /** 0–1: when this block sets off, as a share of the arrival. */
  delay: number;
}

interface Section {
  kind: SceneKind;
  /** -1 left, 0 centre, 1 right of the screen (the side opposite the card). */
  side: number;
  /** Metres below the surface (data-depth). */
  depth: number;
}

const DEFAULT_SECTIONS: Section[] = [{ kind: 'jelly', side: 1.2, depth: 0 }];

export interface EngineOptions {
  reduceMotion: boolean;
  /** Called when the dive depth changes: metres below the surface, and darkness 0–1. */
  onDepth?: (metres: number, dark: number) => void;
}

export function createEngine(canvas: HTMLCanvasElement, opts: EngineOptions): Engine {
  const { reduceMotion, onDepth } = opts;

  /* ---------- Renderer ---------- */
  // Colours are authored as plain sRGB hex and used as-is in the shaders.
  THREE.ColorManagement.enabled = false;
  // premultipliedAlpha off: the clear below keeps white paper with alpha 0 (premultiplied, it would clear to black).
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    premultipliedAlpha: false,
  });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(PAPER, 0); // alpha 0: the scene's alpha channel is the glow

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);

  /* ---------- Blocks ---------- */
  const blockUniforms = {
    uShadowTint: { value: new THREE.Vector3(0.8, 0.8, 0.93) },
    uFogColor: { value: new THREE.Color(PAPER) },
    uFogNear: { value: 70 },
    uFogFar: { value: 100 },
  };
  const blockMat = new THREE.ShaderMaterial({
    uniforms: blockUniforms,
    vertexShader: BLOCK_VS,
    fragmentShader: BLOCK_FS,
  });
  const geo = roundedBox(0.96, 0.1, 4);

  const WHITE = new THREE.Color(1, 1, 1);
  const PALE = new THREE.Color(BLUES.pale);
  const dummy = new THREE.Object3D();
  const put = (
    mesh: THREE.InstancedMesh,
    i: number,
    x: number,
    y: number,
    z: number,
    s: number,
    color: THREE.Color,
    quat?: THREE.Quaternion,
  ) => {
    dummy.position.set(x, y, z);
    if (quat) dummy.quaternion.copy(quat);
    else dummy.quaternion.identity();
    dummy.scale.setScalar(Math.max(s, 1e-4)); // never zero, so the instance matrix stays invertible
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color);
  };

  /* ---------- Story blocks ---------- */
  const glow = new Float32Array(PARTICLES);
  const glowAttr = new THREE.InstancedBufferAttribute(glow, 1);
  glowAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aGlow', glowAttr);
  // Photophores: a few blocks flash now and then (only the deep print shows it). -1 = never.
  const photo = Float32Array.from({ length: PARTICLES }, () => (Math.random() < PHOTOPHORES ? Math.random() : -1));
  const partMesh = new THREE.InstancedMesh(geo, blockMat, PARTICLES);
  partMesh.frustumCulled = false;
  for (let i = 0; i < PARTICLES; i++) partMesh.setColorAt(i, WHITE);
  scene.add(partMesh);

  /* ---------- Props: small models on the descent line, pinned to their [data-prop] slots ---------- */
  const propGeo = roundedBox(0.96, 0.1, 4);
  const propGlow = new Float32Array(MAX_PROP_BLOCKS);
  const propGlowAttr = new THREE.InstancedBufferAttribute(propGlow, 1);
  propGlowAttr.setUsage(THREE.DynamicDrawUsage);
  propGeo.setAttribute('aGlow', propGlowAttr);
  const propMesh = new THREE.InstancedMesh(propGeo, blockMat, MAX_PROP_BLOCKS);
  propMesh.frustumCulled = false;
  for (let i = 0; i < MAX_PROP_BLOCKS; i++) propMesh.setColorAt(i, WHITE);
  propMesh.count = 0;
  scene.add(propMesh);
  const propColors = HEX.map((h) => new THREE.Color(h));
  const propModels = new Map<PropKind, Prop>();
  let propEls: HTMLElement[] = [];

  let T = 0; // seconds since load
  let time = 0;
  const Y_UP = new THREE.Vector3(0, 1, 0);
  const MIN_SCALE = new THREE.Vector3(1e-4, 1e-4, 1e-4); // never zero, so instance matrices stay invertible

  // Every block starts somewhere below the screen and rises into the hero formation.
  const arrivals: Arrival[] = Array.from({ length: PARTICLES }, () => ({
    from: new THREE.Vector3((Math.random() - 0.3) * 30, -14 - Math.random() * 10, (Math.random() - 0.5) * 10),
    bend: new THREE.Vector3((Math.random() - 0.5) * 8, -2 - Math.random() * 3, (Math.random() - 0.5) * 4),
    axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
    angle: Math.PI * (2 + Math.random() * 2),
    delay: Math.random() * 0.45,
  }));

  /* ---------- Sections: which formation is on screen, and how far the morph to the next has got ---------- */
  let sectionEls: HTMLElement[] = [];
  let sections: Section[] = DEFAULT_SECTIONS;
  let fTarget = 0; // section index under the viewport centre, fractional between centres
  let fS = 0; // eased copy, for a little inertia
  let fVel = 0;
  let measured = false;

  function readSections() {
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-scene]'));
    if (els.length === sectionEls.length && els.every((el, i) => el === sectionEls[i])) return;
    sectionEls = els;
    sections = els.length
      ? els.map((el) => ({
          kind: isSceneKind(el.dataset.scene) ? el.dataset.scene : 'jelly',
          side: Number(el.dataset.side ?? 0) || 0,
          depth: Number(el.dataset.depth ?? 0) || 0,
        }))
      : DEFAULT_SECTIONS;
  }

  function updateSections(dt: number) {
    readSections();
    const vc = window.innerHeight / 2;
    const centres = sectionEls.map((el) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    let f = 0;
    // Before the story has laid out (no height yet), every centre sits above the middle of the
    // viewport and would read as "last section". Hold on the first section until it has.
    const laidOut = sectionEls.length > 1 && sectionEls[0].getBoundingClientRect().height > 0;
    if (laidOut && centres.length > 1) {
      if (vc >= centres[centres.length - 1]) f = centres.length - 1;
      else {
        for (let i = 0; i < centres.length - 1; i++) {
          if (vc < centres[i + 1]) {
            f = i + Math.max(0, (vc - centres[i]) / (centres[i + 1] - centres[i]));
            break;
          }
        }
      }
    }
    fTarget = f;
    if (!measured && laidOut) {
      // First real measurement (also a reload half-way down the page): jump, do not morph through.
      measured = true;
      fS = fTarget;
    }
    const prev = fS;
    fS += (fTarget - fS) * Math.min(1, dt * SCROLL_FOLLOW);
    if (Math.abs(fTarget - fS) < 1e-4) fS = fTarget;
    fVel = (fS - prev) / Math.max(dt, 1e-3);
  }

  /* ---------- Formation placement ---------- */
  const halfH = Math.tan(THREE.MathUtils.degToRad(15)) * STORY_DIST;
  let halfW = halfH;
  let narrow = false;
  const anchorPos = [new THREE.Vector3(), new THREE.Vector3()];
  const anchorQuat = [new THREE.Quaternion(), new THREE.Quaternion()];
  const anchorScale = [1, 1];
  function placeAnchor(slot: 0 | 1, sec: Section) {
    anchorScale[slot] = anchorFor(sec, anchorPos[slot], anchorQuat[slot]);
  }
  /** Where a section's formation sits: position and turn written to `pos` / `quat`; returns its scale. */
  function anchorFor(sec: Section, pos: THREE.Vector3, quat: THREE.Quaternion) {
    const sc = SCENES[sec.kind];
    if (sc.fill) {
      // Full screen, centred: the scene's radius is half the screen height.
      pos.set(0, 0, 0);
      quat.identity();
      return halfH / sc.radius;
    }
    const idx = sections.indexOf(sec);
    // Story sections alternate a little above and below the centre (the hero stays centred), so an
    // animal that stays from one section to the next swims diagonally across the screen.
    const rise = idx > 0 ? (idx % 2 ? -SECTION_RISE : SECTION_RISE) : 0;
    // Wide: beside the card. Narrow: small, in the free band above the centred text, nudged left or right.
    const fitR = narrow ? Math.min(halfH * 0.26, halfW * 0.8) : Math.min(halfH * 0.78, halfW * 0.42) * (idx > 0 ? CHAPTER_SIZE : 1);
    if (narrow) pos.set(Math.sign(sec.side) * halfW * 0.25 * (idx > 0 ? 1 : 0), halfH * 0.62, 0);
    else pos.set(sec.side * halfW * 0.5, rise * 2 * halfH, 0);
    const side = narrow ? 0 : sec.side;
    quat.setFromAxisAngle(Y_UP, -side * 0.22); // turn a little toward the centre
    return fitR / sc.radius;
  }

  /* ---------- Story update: arrival → hero formation, then scroll-driven morphs ---------- */
  const poseA = newPose();
  const poseB = newPose();
  const ctxA: SceneCtx = { t: 0, swim: null, aspect: 1 };
  const ctxB: SceneCtx = { t: 0, swim: null, aspect: 1 };
  const qTmp = new THREE.Quaternion();
  const vTmp = new THREE.Vector3();
  const qSpin = new THREE.Quaternion();
  let morph = 0; // 0–1 progress of the current section-to-section morph

  /* ---------- Swimming: each animal of a Swimmer scene has its own place and speed (world units) ---------- */
  const MAX_ANIMALS = 8;
  const swimPos = Array.from({ length: MAX_ANIMALS }, () => new THREE.Vector3());
  const swimVel = Array.from({ length: MAX_ANIMALS }, () => new THREE.Vector3());
  const swimState: SwimState = {
    tilt: Array.from({ length: MAX_ANIMALS }, () => new THREE.Quaternion()),
    vel: Array.from({ length: MAX_ANIMALS }, () => new THREE.Vector3()),
  };
  const swimQuat = new THREE.Quaternion(); // the group's turn, eased toward its place's
  const swimHome = new THREE.Vector3(); // where loose blocks (plankton) sit: the screen centre
  let swimScale = 1;
  let swimLive = false; // false → snap to the target the next time a swimmer is on screen
  const tPos = new THREE.Vector3();
  const tQuat = new THREE.Quaternion();
  const vDir = new THREE.Vector3();
  const vWant = new THREE.Vector3();
  const qInv = new THREE.Quaternion();
  const leanAxis = new THREE.Vector3();
  const qLean = new THREE.Quaternion();

  /**
   * Move each animal toward the place of the section it now belongs to. Speed only changes with
   * its strokes (plus a little drift) and water drag slows it in between, so it swims in pulses,
   * eases in near its place and arrives in its own time instead of following the scroll.
   */
  function updateSwim(dt: number, ts: number, target: Section) {
    const sw = SCENES[target.kind].swim;
    if (!sw) return;
    const sc = anchorFor(target, tPos, tQuat);
    const snap = !swimLive || reduceMotion || T < ARRIVE_TO;
    if (snap) {
      for (let a = 0; a < sw.count; a++) {
        swimPos[a].copy(tPos);
        swimVel[a].set(0, 0, 0);
        swimState.tilt[a].identity();
        swimState.vel[a].set(0, 0, 0);
      }
      swimQuat.copy(tQuat);
      swimScale = sc;
      swimHome.set(0, tPos.y, 0);
      swimLive = true;
      return;
    }
    swimQuat.slerp(tQuat, Math.min(1, dt * SWIM_TURN));
    swimScale += (sc - swimScale) * Math.min(1, dt * SWIM_TURN);
    swimHome.lerp(vDir.set(0, tPos.y, 0), Math.min(1, dt * SWIM_TURN));
    qInv.copy(swimQuat).invert();
    for (let a = 0; a < sw.count; a++) {
      vDir.subVectors(tPos, swimPos[a]);
      const dist = vDir.length();
      const near = 1 - Math.min(1, dist / (SWIM_SLOW * halfW)); // 0 far … 1 at its place
      // Each stroke pulls the speed toward a cruise aimed at its place (slower when close);
      // between strokes the animal coasts and the water slows it.
      vWant.copy(vDir).multiplyScalar(dist > 1e-4 ? (SWIM_SPEED * halfW * (1 - near)) / dist : 0);
      const push = SWIM_DRIFT + (1 - SWIM_DRIFT) * sw.push(a, ts);
      swimVel[a].lerp(vWant, Math.min(1, SWIM_GRIP * push * dt));
      swimVel[a].multiplyScalar(Math.exp(-(SWIM_DRAG + SWIM_BRAKE * near) * dt));
      swimPos[a].addScaledVector(swimVel[a], dt);
      swimPos[a].addScaledVector(vDir, 1 - Math.exp(-SWIM_SETTLE * near * dt));
      // Hand the scene its speed and lean in its own units.
      const vLocal = swimState.vel[a].copy(swimVel[a]).divideScalar(swimScale).applyQuaternion(qInv);
      const speed = vLocal.length();
      leanAxis.set(vLocal.z, 0, -vLocal.x); // up × velocity: tips the bell's top toward the motion
      const lean = Math.min(SWIM_LEAN_MAX, speed * SWIM_LEAN);
      if (leanAxis.lengthSq() > 1e-8) qLean.setFromAxisAngle(leanAxis.normalize(), lean);
      else qLean.identity();
      swimState.tilt[a].slerp(qLean, Math.min(1, dt * 4));
    }
  }

  /** Scene pose → world for a swimming animal (a ≥ 0) or a loose block (a = -1). */
  function toSwimWorld(o: typeof poseA, a: number) {
    o.p.multiplyScalar(swimScale).applyQuaternion(swimQuat).add(a >= 0 ? swimPos[a] : swimHome);
    o.q.premultiply(swimQuat);
    o.s *= swimScale;
  }
  const edgeShift = new THREE.Vector2(); // world units the swimmers are moved left (x) and down (y) to stay on screen
  const edgeWant = new THREE.Vector2();
  let metres = -1; // dive depth, between the depths of the two sections on screen
  let dark = 0; // 0 surface → 1 abyss
  let deep = 0; // 0 ink on paper → 1 light in the dark

  /**
   * The ending (src/engine/ending.ts): the morph into the last section's scene plays on a clock while the
   * page marks that section END_CLASS (src/components/useEnding.ts decides when), and plays back when the
   * mark goes. Returns 0–1 progress, or -1 when the last section shares the scene before it (no morph).
   */
  let endWant = 0;
  let endP = 0;
  let endMeasured = false;
  function updateEnding(dt: number, last: number) {
    const el = sectionEls[last];
    if (!el || last < 1 || sections[last].kind === sections[last - 1].kind) return -1;
    endWant = el.classList.contains(END_CLASS) ? 1 : 0;
    if (!endMeasured && measured) {
      endMeasured = true; // a reload at the bottom starts at the end, without playing it
      endP = endWant;
    }
    const step = reduceMotion ? 1 : dt / END_TIME;
    endP = endWant > endP ? Math.min(endWant, endP + step) : Math.max(endWant, endP - step * END_BACK);
    return endP;
  }

  function updateStory(dt: number) {
    updateSections(dt);
    const last = sections.length - 1;
    let iA = Math.min(last, Math.floor(fS));
    let iB = Math.min(last, iA + 1);
    let frac = fS - iA;
    // Sections that share a scene do not morph: its animals swim over (updateSwim).
    morph =
      iA === iB || sections[iA].kind === sections[iB].kind ? 0 : THREE.MathUtils.smoothstep(frac, MORPH_FROM, MORPH_TO);
    // The morph into the last section does not follow the scroll: it plays on its own clock.
    const end = updateEnding(dt, last);
    // While it plays (either way) it owns the scene, wherever the page is: it is never cut short, so the
    // stream never jumps to the jellyfish. Afterwards the jellyfish swim to the section on screen.
    // Linear: each block already eases its own part (MORPH_STAGGER), so the motion is even from start to end.
    if (end > 0) {
      iA = end >= 1 ? last : last - 1;
      iB = last;
      frac = end;
      morph = end >= 1 ? 0 : end;
    } else if (end === 0) {
      if (iB === last) {
        // Not started yet: hold the section before it.
        iA = iB = last - 1;
        frac = 0;
        morph = 0;
      }
    }
    const secA = sections[iA];
    const secB = sections[iB];
    placeAnchor(0, secA);
    placeAnchor(1, secB);
    const m = Math.round(THREE.MathUtils.lerp(secA.depth, secB.depth, frac));
    if (m !== metres) {
      metres = m;
      dark = darkAt(m);
      deep = deepOf(dark);
      onDepth?.(m, dark);
    }

    const ts = reduceMotion ? STILL_TIME : time;
    ctxA.t = ctxB.t = ts;
    ctxA.aspect = ctxB.aspect = halfW / halfH;
    const scA = SCENES[secA.kind];
    const scB = SCENES[secB.kind];
    // A swimming scene heads for the nearest section that shows it (the current one while it morphs away).
    const swimmer = scA.swim;
    if (swimmer) {
      const near = sections[Math.min(last, Math.round(fS))];
      updateSwim(dt, ts, near.kind === secA.kind ? near : secA);
    } else swimLive = false;
    ctxA.swim = swimmer ? swimState : null;

    // On load, blocks rise from below and settle into the first formation, a few at a time.
    const arriving = T < ARRIVE_TO && !reduceMotion;
    const wAll = THREE.MathUtils.clamp((T - ARRIVE_FROM) / (ARRIVE_TO - ARRIVE_FROM), 0, 1);
    const burst = MORPH_BURST * (reduceMotion ? 0 : 1);
    const animal = swimmer?.animal;
    // Keep the swimmers on screen: measure how far past the edges they reach (before the shift), shift by edgeShift.
    // Measured on the formation itself, so during the arrival the shift is already in place when the blocks land.
    const measure = !!animal && morph === 0;
    let overR = 0;
    let overL = 0;
    let overT = 0;
    let overB = 0;
    // The text column of the section on screen is the left bound (the hero keeps its own framing).
    let leftBound = -Infinity;
    const iNear = Math.min(last, Math.round(fS));
    const txt = measure && !narrow && iNear > 0 ? sectionEls[iNear]?.querySelector<HTMLElement>('.txt') : null;
    if (txt) leftBound = (txt.getBoundingClientRect().right / window.innerWidth) * 2 - 1 + TEXT_GAP;
    // Skip the blocks the scene hides, unless a morph needs them.
    const used = morph > 0 ? PARTICLES : Math.min(PARTICLES, scA.used ?? PARTICLES);
    for (let i = 0; i < used; i++) {
      poseA.g = 0;
      scA.sample(i, ctxA, poseA);
      if (animal) toSwimWorld(poseA, animal[i]);
      else toWorld(poseA, 0);
      if (morph > 0) {
        poseB.g = 0;
        scB.sample(i, ctxB, poseB);
        toWorld(poseB, 1);
        let k = THREE.MathUtils.clamp((morph - STAGGER[i] * MORPH_STAGGER) / (1 - MORPH_STAGGER), 0, 1);
        k = k * k * k * (k * (k * 6 - 15) + 10);
        const arc = Math.sin(Math.PI * k);
        poseA.p.lerp(poseB.p, k).addScaledVector(BURST_DIR[i], arc * burst * anchorScale[0] * 2);
        qSpin.setFromAxisAngle(SPIN_AXIS[i], k * MORPH_SPIN * Math.PI * 2 * (reduceMotion ? 0 : 1));
        poseA.q.slerp(poseB.q, k).premultiply(qSpin);
        poseA.s = THREE.MathUtils.lerp(poseA.s, poseB.s, k);
        poseA.c.lerp(poseB.c, k);
        poseA.g = THREE.MathUtils.lerp(poseA.g, poseB.g, k);
      }
      if (photo[i] >= 0) poseA.g = Math.max(poseA.g, 0.9 * Math.max(0, Math.sin(ts * 0.7 + photo[i] * 40)) ** 16);
      if (measure && animal[i] >= 0) {
        const vis = (STORY_DIST - poseA.p.z) / STORY_DIST; // the screen's half-size at this block's depth, as a share
        const pad = poseA.s * 0.75;
        overR = Math.max(overR, (poseA.p.x + pad) / (halfW * vis) - EDGE_X);
        overL = Math.max(overL, leftBound - (poseA.p.x - pad) / (halfW * vis));
        overT = Math.max(overT, (poseA.p.y + pad) / (halfH * vis) - EDGE_Y);
        overB = Math.max(overB, (pad - poseA.p.y) / (halfH * vis) - EDGE_Y);
      }
      if (arriving) {
        // Each block flies a fixed curve from below into its place: quick at first, then a long, soft landing
        // (ease-out), so the last of the distance closes as gently as the rest and nothing snaps.
        const a = arrivals[i];
        const u = THREE.MathUtils.clamp((wAll - a.delay) / (1 - a.delay), 0, 1);
        const w = 1 - (1 - u) ** 3;
        const v = 1 - w;
        vTmp.lerpVectors(a.from, poseA.p, 0.5).add(a.bend); // the curve's control point
        poseA.p.multiplyScalar(w * w).addScaledVector(vTmp, 2 * v * w).addScaledVector(a.from, v * v);
        // The spin unwinds to the formation's own turn, so there is no flip at the end.
        poseA.q.premultiply(qTmp.setFromAxisAngle(a.axis, v * a.angle));
        poseA.s *= Math.min(1, u * 4);
        poseA.c.lerpColors(PALE, poseA.c, w);
        poseA.g *= w;
      }
      poseA.p.x -= edgeShift.x;
      poseA.p.y -= edgeShift.y;
      glow[i] = poseA.g;
      put(partMesh, i, poseA.p.x, poseA.p.y, poseA.p.z, poseA.s, poseA.c, poseA.q);
    }
    // Ease toward the shift that brings them back inside; hold it mid-morph, let it go when no swimmer is on screen.
    // The screen edge wins over the text bound when there is no room for both.
    if (measure) edgeWant.set(overR > 0 ? overR * halfW : -overL * halfW, overT > 0 ? overT * halfH : -overB * halfH);
    else if (!animal) edgeWant.set(0, 0);
    edgeShift.lerp(edgeWant, reduceMotion || arriving ? 1 : Math.min(1, dt * EDGE_EASE));
    partMesh.count = used;
    partMesh.instanceMatrix.needsUpdate = true;
    if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
    glowAttr.needsUpdate = true;


  }

  /** Scene-local pose → world, using the anchor of slot 0 (current section) or 1 (next). */
  function toWorld(o: typeof poseA, slot: 0 | 1) {
    const sc = anchorScale[slot];
    o.p.multiplyScalar(sc).applyQuaternion(anchorQuat[slot]).add(anchorPos[slot]);
    o.q.premultiply(anchorQuat[slot]);
    o.s *= sc;
  }

  const pointer = new THREE.Vector2();
  const eased = new THREE.Vector2();
  const onPointerMove = (e: PointerEvent) => {
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  };

  const pOut: PropOut = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, g: 0 };
  const pCentre = new THREE.Vector3();
  const pRay = new THREE.Vector3();
  const pQuat = new THREE.Quaternion();
  const pTilt = new THREE.Quaternion();
  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const pEuler = new THREE.Euler();
  const pBlockQuat = new THREE.Quaternion();
  const pPos = new THREE.Vector3();
  const pScale = new THREE.Vector3();
  const pMat = new THREE.Matrix4();

  /** Draw each prop whose slot is on screen, centred on the slot and scaled to its width. Runs after the camera moves. */
  function updateProps(ts: number) {
    const els = document.querySelectorAll<HTMLElement>('[data-prop]');
    if (els.length !== propEls.length || Array.from(els).some((el, i) => el !== propEls[i])) propEls = Array.from(els);
    camera.updateMatrixWorld();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const unitsPerPx = (2 * halfH) / vh; // on the z = 0 plane, where the props sit
    let n = 0;
    for (const el of propEls) {
      const kind = el.dataset.prop;
      if (!isPropKind(kind)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.bottom < -r.height || r.top > vh + r.height) continue;
      let prop = propModels.get(kind);
      if (!prop) propModels.set(kind, (prop = PROPS[kind]()));
      if (n + prop.blocks.length > MAX_PROP_BLOCKS) break;
      // Slot centre → the point on the z = 0 plane under it (follows the camera's pointer parallax).
      pCentre.set(((r.left + r.width / 2) / vw) * 2 - 1, 1 - ((r.top + r.height / 2) / vh) * 2, 0.5).unproject(camera);
      pRay.subVectors(pCentre, camera.position).normalize();
      pCentre.copy(camera.position).addScaledVector(pRay, -camera.position.z / pRay.z);
      const scale = ((r.width / 2) * unitsPerPx) / PROP_RADIUS;
      pQuat.setFromAxisAngle(Y_UP, prop.yaw(ts)).premultiply(pTilt.setFromAxisAngle(X_AXIS, prop.tilt ?? 0));
      for (const q of prop.blocks) {
        pOut.x = q.x ?? 0;
        pOut.y = q.y ?? 0;
        pOut.z = q.z ?? 0;
        pOut.rx = pOut.ry = pOut.rz = 0;
        pOut.sx = pOut.sy = pOut.sz = q.s ?? 1;
        pOut.g = q.g ?? 0;
        prop.place(q, ts, pOut);
        pPos.set(pOut.x, pOut.y + prop.lift, pOut.z).applyQuaternion(pQuat).multiplyScalar(scale).add(pCentre);
        pBlockQuat.setFromEuler(pEuler.set(pOut.rx, pOut.ry, pOut.rz)).premultiply(pQuat);
        pScale.set(pOut.sx, pOut.sy, pOut.sz).multiplyScalar(scale).max(MIN_SCALE);
        propMesh.setMatrixAt(n, pMat.compose(pPos, pBlockQuat, pScale));
        propMesh.setColorAt(n, propColors[q.c]);
        propGlow[n] = pOut.g;
        n++;
      }
    }
    propMesh.count = n;
    propMesh.instanceMatrix.needsUpdate = true;
    if (propMesh.instanceColor) propMesh.instanceColor.needsUpdate = true;
    propGlowAttr.needsUpdate = true;
  }

  const fPos = new THREE.Vector3();
  const fLook = new THREE.Vector3(0, 0, 0);
  function updateCamera(dt: number) {
    eased.lerp(pointer, Math.min(1, dt * 3));
    // Fixed camera, with a little pointer parallax and a nudge from scroll speed.
    fPos.set(eased.x * 1.1, -eased.y * 0.7 - THREE.MathUtils.clamp(fVel, -2, 2) * 0.3, STORY_DIST);
    camera.position.copy(fPos);
    camera.lookAt(fLook);
  }
  blockUniforms.uFogNear.value = STORY_DIST + 3;
  blockUniforms.uFogFar.value = STORY_DIST + 26;

  /* ---------- Watercolour wash: scene pigment at quarter resolution, blurred ---------- */
  const rt = new THREE.WebGLRenderTarget(2, 2, { samples: 4 });
  const smallOpts = { depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const washA = new THREE.WebGLRenderTarget(2, 2, smallOpts);
  const washB = new THREE.WebGLRenderTarget(2, 2, smallOpts);
  const quadPass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD_VS, fragmentShader, depthTest: false, depthWrite: false });
  const pigment = quadPass(PIGMENT_FS, {
    tScene: { value: rt.texture },
    uTexel: { value: new THREE.Vector2() },
    uPaper: { value: new THREE.Color(PAPER) },
    uDeep: { value: 0 },
  });
  const blur = quadPass(BLUR_FS, { tMap: { value: null }, uDir: { value: new THREE.Vector2() } });

  /* ---------- Halftone print pass ---------- */
  const post = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: rt.texture },
      tWash: { value: washB.texture },
      uRes: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: dpr },
      uCell: { value: HALFTONE_CELL },
      uMis: { value: 1 },
      uPaper: { value: new THREE.Color(PAPER) },
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uTide: { value: TIDE },
      uWash: { value: WASH },
      uEdge: { value: WASH_EDGE },
      uGrain: { value: GRAIN },
      uTideA: { value: new THREE.Color(BLUES.light) },
      uTideB: { value: new THREE.Color(BLUES.lagoon) },
      uDark: { value: 0 },
      uWater: { value: WATER.map((w) => new THREE.Color(w.hex)) },
      uWaterAt: { value: WATER.map((w) => w.at) },
      uGlowA: { value: new THREE.Color(GLOW.aqua) },
      uGlowB: { value: new THREE.Color(GLOW.violet) },
      uGlowCore: { value: new THREE.Color(GLOW.core) },
    },
    vertexShader: QUAD_VS,
    fragmentShader: HALFTONE_FS,
    depthTest: false,
    depthWrite: false,
  });
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const postScene = new THREE.Scene();
  const quad = new THREE.Mesh(quadGeo, post);
  quad.frustumCulled = false;
  postScene.add(quad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    rt.setSize(Math.round(w * dpr), Math.round(h * dpr));
    const sw = Math.max(1, Math.round((w * dpr) / 4));
    const sh = Math.max(1, Math.round((h * dpr) / 4));
    washA.setSize(sw, sh);
    washB.setSize(sw, sh);
    pigment.uniforms.uTexel.value.set(1 / sw, 1 / sh);
    post.uniforms.uRes.value.set(Math.round(w * dpr), Math.round(h * dpr));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    halfW = halfH * camera.aspect;
    narrow = camera.aspect < 1.15 || w <= 760;
  }

  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', onPointerMove);
  resize();

  const runPass = (m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) => {
    quad.material = m;
    renderer.setRenderTarget(target);
    renderer.render(postScene, postCam);
  };
  /** Pigment down to quarter resolution, then three blurs; WASH_BLEED sets the blur reach. */
  function renderWash() {
    const reach = 0.6 + (WASH_BLEED + HALO_REACH * deep) * 2.8;
    pigment.uniforms.uDeep.value = deep;
    runPass(pigment, washA);
    blur.uniforms.tMap.value = washA.texture;
    blur.uniforms.uDir.value.set(reach / washA.width, 0);
    runPass(blur, washB);
    blur.uniforms.tMap.value = washB.texture;
    blur.uniforms.uDir.value.set(0, reach / washA.height);
    runPass(blur, washA);
    blur.uniforms.tMap.value = washA.texture;
    blur.uniforms.uDir.value.set((reach * 0.6) / washA.width, (reach * 0.6) / washA.height);
    runPass(blur, washB);
  }

  /* ---------- Loop ---------- */
  let last = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    T += dt;
    updateStory(dt);
    updateCamera(dt);
    updateProps(reduceMotion ? STILL_TIME : time);
    // The dot screen swells at the middle of every morph, and the inks separate.
    const mid = reduceMotion ? 0 : Math.sin(Math.PI * morph);
    const swell = MORPH_SWELL * mid;
    post.uniforms.uCell.value = HALFTONE_CELL * (1 + swell);
    post.uniforms.uMis.value = 1 + MORPH_MIS * mid;
    post.uniforms.uTide.value = TIDE * (reduceMotion ? 1 : THREE.MathUtils.smootherstep(T, TIDE_IN_FROM, TIDE_IN_TO));
    post.uniforms.uTime.value = reduceMotion ? STILL_TIME : time;
    post.uniforms.uScroll.value = window.scrollY / window.innerHeight;
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    post.uniforms.uDark.value = dark;
    if (WASH > 0 || deep > 0) renderWash();
    quad.material = post;
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      geo.dispose();
      quadGeo.dispose();
      blockMat.dispose();
      post.dispose();
      pigment.dispose();
      blur.dispose();
      rt.dispose();
      washA.dispose();
      washB.dispose();
      partMesh.dispose();
      propGeo.dispose();
      propMesh.dispose();
      renderer.dispose();
    },
  };
}
