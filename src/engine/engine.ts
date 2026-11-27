import * as THREE from 'three';
import { Board, H, SHAPE_COLOR, W, X, Y } from './game';
import { roundedBox } from './geometry';
import { Media } from './media';
import { HEX, INK, PAPER } from './palette';
import {
  BURST_DIR,
  GX,
  GY,
  N,
  RAMP,
  RAMP_STOPS,
  SCENES,
  SPIN_AXIS,
  STAGGER,
  isSceneKind,
  newPose,
  type SceneCtx,
  type SceneKind,
} from './scenes';
import { BLOCK_FS, BLOCK_VS, HALFTONE_FS, QUAD_VS, SCREEN_FS, SCREEN_VS } from './shaders';

export type Action = 'left' | 'right' | 'rotate' | 'down' | 'drop';

export interface EngineEvents {
  /** Lines cleared so far (capped at the goal). */
  onLines(n: number): void;
  onToast(msg: string): void;
  /** The board burst; the HUD should fade out. */
  onBurst(): void;
  /** The burst has settled enough to show the story. */
  onStoryReveal(): void;
}

export interface Engine {
  act(a: Action): void;
  skip(): void;
  replay(): void;
  dispose(): void;
}

/* Tuning */
const PARTICLES = N; // every story scene places exactly N blocks (src/engine/scenes.ts)
const STORY_DIST = 30; // story camera distance from the formations
const HALFTONE_CELL = 4.5; // dot pitch in CSS px
const STORY_REVEAL_AT = 1.2; // seconds after the burst
const MORPH_FROM = 0.2; // share of the scroll between two section centres where the morph starts …
const MORPH_TO = 0.8; // … and ends; outside it the formation holds and loops
const MORPH_STAGGER = 0.55; // 0 = all blocks move together, → 1 = they peel off one by one
const MORPH_BURST = 1; // how far blocks fly out mid-morph (× BURST_DIR)
const MORPH_SPIN = 1; // full turns each block makes in transit
const MORPH_SWELL = 0.35; // halftone dot swell at the middle of a morph
const MORPH_MIS = 3; // extra ink misregistration at the middle of a morph
const STILL_TIME = 5; // scene clock under prefers-reduced-motion (loops hold on this frame)

interface Particle {
  phys: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  grow: boolean;
  axis: THREE.Vector3;
  angle: number;
  spin: number;
  idle: number;
  phase: number;
  scale: number;
}

interface Section {
  kind: SceneKind;
  /** -1 left, 0 centre, 1 right of the screen (the side opposite the card). */
  side: number;
  video: string | null;
}

const DEFAULT_SECTIONS: Section[] = [{ kind: 'drift', side: 1, video: null }];

export function createEngine(
  canvas: HTMLCanvasElement,
  events: EngineEvents,
  opts: { reduceMotion: boolean },
): Engine {
  const { reduceMotion } = opts;

  /* ---------- Renderer ---------- */
  // Colours are authored as plain sRGB hex and used as-is in the shaders.
  THREE.ColorManagement.enabled = false;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(PAPER, 1);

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

  const COLS = HEX.map((h) => new THREE.Color(h));
  const WHITE = new THREE.Color(1, 1, 1);
  const tmpC = new THREE.Color();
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
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color);
  };

  /* ---------- Board ---------- */
  let mode: 'game' | 'explode' = 'game';
  const board = new Board({
    onLines: events.onLines,
    onToast: events.onToast,
    onWin: () => startExplosion(),
  });

  const gameGroup = new THREE.Group();
  scene.add(gameGroup);
  const gameMesh = new THREE.InstancedMesh(geo, blockMat, W * H + 16);
  gameMesh.frustumCulled = false;
  for (let i = 0; i < W * H + 16; i++) gameMesh.setColorAt(i, WHITE);
  gameGroup.add(gameMesh);

  const inkMat = new THREE.MeshBasicMaterial({ color: INK });
  const frameGeos: THREE.BufferGeometry[] = [];
  const bar = (w: number, h: number, x: number, y: number) => {
    const g = new THREE.BoxGeometry(w, h, 0.9);
    frameGeos.push(g);
    const m = new THREE.Mesh(g, inkMat);
    m.position.set(x, y, 0);
    gameGroup.add(m);
  };
  bar(0.16, H + 0.32, -W / 2 - 0.14, 0.08);
  bar(0.16, H + 0.32, W / 2 + 0.14, 0.08);
  bar(W + 0.44, 0.16, 0, -H / 2 - 0.14);
  const panelGeo = new THREE.PlaneGeometry(W, H);
  const panelMat = new THREE.MeshBasicMaterial({ color: '#F1F0F8' });
  const panel = new THREE.Mesh(panelGeo, panelMat);
  panel.position.z = -0.6;
  gameGroup.add(panel);

  function drawGame(dt: number) {
    let n = 0;
    const { grid, clearing, piece } = board;
    const clearT = clearing ? Math.min(1, clearing.t / board.clearDuration()) : 0;
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const v = grid[r][c];
        if (v < 0) continue;
        let s = 1;
        tmpC.copy(COLS[v]);
        if (clearing && clearing.rows.includes(r)) {
          s = 1 + 0.3 * Math.sin(Math.PI * clearT);
          tmpC.lerp(WHITE, clearT * 0.85);
        }
        put(gameMesh, n++, X(c), Y(r), 0, s, tmpC);
      }
    }
    if (piece && !clearing) {
      const k = Math.min(1, dt * 22);
      piece.vx += (piece.x - piece.vx) * k;
      piece.vy += (piece.y - piece.vy) * k;
      const color = COLS[SHAPE_COLOR[piece.type]];
      const gy = board.dropY();
      if (gy !== piece.y) {
        tmpC.copy(color).lerp(WHITE, 0.72);
        for (const [cx, cy] of piece.cells) {
          if (gy + cy < H) put(gameMesh, n++, X(piece.x + cx), Y(gy + cy), 0, 0.9, tmpC);
        }
      }
      for (const [cx, cy] of piece.cells) {
        if (piece.vy + cy < H - 0.5) put(gameMesh, n++, X(piece.vx + cx), Y(piece.vy + cy), 0, 1, color);
      }
    }
    gameMesh.count = n;
    gameMesh.instanceMatrix.needsUpdate = true;
    if (gameMesh.instanceColor) gameMesh.instanceColor.needsUpdate = true;
  }

  /* ---------- Burst and the story field ---------- */
  const partMesh = new THREE.InstancedMesh(geo, blockMat, PARTICLES);
  partMesh.frustumCulled = false;
  partMesh.visible = false;
  for (let i = 0; i < PARTICLES; i++) partMesh.setColorAt(i, WHITE);
  scene.add(partMesh);

  let parts: Particle[] = [];
  let T = 0;
  let time = 0;
  let storyShown = false;
  const Y_UP = new THREE.Vector3(0, 1, 0);

  function startExplosion() {
    if (mode !== 'game') return;
    mode = 'explode';
    T = reduceMotion ? 4 : 0;
    const g = gameGroup.position;
    const center = new THREE.Vector3(g.x, g.y + Y(1.5), g.z);
    const list: { pos: THREE.Vector3; color: THREE.Color; grow: boolean }[] = [];
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const v = board.grid[r][c];
        if (v >= 0) list.push({ pos: new THREE.Vector3(g.x + X(c), g.y + Y(r), g.z), color: COLS[v], grow: false });
      }
    }
    const piece = board.piece;
    if (piece) {
      for (const [cx, cy] of piece.cells) {
        list.push({
          pos: new THREE.Vector3(g.x + X(piece.x + cx), g.y + Y(piece.y + cy), g.z),
          color: COLS[SHAPE_COLOR[piece.type]],
          grow: false,
        });
      }
    }
    while (list.length < PARTICLES) {
      list.push({
        pos: new THREE.Vector3(
          g.x + (Math.random() - 0.5) * W,
          g.y + Y(0) + Math.random() * 6,
          g.z + (Math.random() - 0.5),
        ),
        color: COLS[Math.floor(Math.random() * COLS.length)],
        grow: true,
      });
    }
    parts = list.slice(0, PARTICLES).map((p) => {
      const dir = p.pos.clone().sub(center);
      dir.x += (Math.random() - 0.5) * 2;
      dir.y += (Math.random() - 0.2) * 2;
      dir.z += (Math.random() - 0.3) * 3;
      dir.normalize();
      const vel = dir.multiplyScalar(9 + Math.random() * 16);
      vel.y += 2 + Math.random() * 5;
      vel.z += Math.random() * 12 - 3;
      return {
        phys: p.pos.clone(),
        vel,
        color: p.color,
        grow: p.grow,
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        angle: Math.random() * Math.PI * 2,
        spin: 5 + Math.random() * 10,
        idle: 0.15 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2,
        scale: 0.75 + Math.random() * 0.5,
      };
    });
    gameGroup.visible = false;
    partMesh.visible = true;
    events.onBurst();
  }

  /* ---------- Sections: which formation is on screen, and how far the morph to the next has got ---------- */
  let sectionEls: HTMLElement[] = [];
  let sections: Section[] = DEFAULT_SECTIONS;
  let fTarget = 0; // section index under the viewport centre, fractional between centres
  let fS = 0; // eased copy, for a little inertia
  let fVel = 0;

  function readSections() {
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-scene]'));
    if (els.length === sectionEls.length && els.every((el, i) => el === sectionEls[i])) return;
    sectionEls = els;
    sections = els.length
      ? els.map((el) => ({
          kind: isSceneKind(el.dataset.scene) ? el.dataset.scene : 'drift',
          side: Number(el.dataset.side ?? 0) || 0,
          video: el.dataset.video || null,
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
    if (centres.length > 1) {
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
    const prev = fS;
    fS += (fTarget - fS) * Math.min(1, dt * 6);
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
    const side = narrow ? 0 : sec.side;
    // Wide: beside the card. Narrow: small, in the free band above the centred text.
    const fitR = narrow ? Math.min(halfH * 0.26, halfW * 0.8) : Math.min(halfH * 0.78, halfW * 0.42);
    anchorScale[slot] = fitR / SCENES[sec.kind].radius;
    anchorPos[slot].set(side * halfW * 0.5, narrow ? halfH * 0.62 : 0, 0);
    anchorQuat[slot].setFromAxisAngle(Y_UP, -side * 0.22); // turn a little toward the centre
  }

  /* ---------- Media: one per video source, created when its section comes near ---------- */
  const medias = new Map<string, Media>();
  const mediaFor = (sec: Section) => {
    const key = sec.video ?? '';
    let m = medias.get(key);
    if (!m) {
      m = new Media(sec.video);
      medias.set(key, m);
    }
    return m;
  };

  const screenMat = new THREE.ShaderMaterial({
    uniforms: {
      tMap: { value: null as THREE.Texture | null },
      uUv: { value: new THREE.Vector4(1, 1, 0, 0) },
      uOpacity: { value: 0 },
      uRamp: { value: RAMP.map((c) => new THREE.Vector3(c.r, c.g, c.b)) },
      uStops: { value: RAMP_STOPS },
    },
    vertexShader: SCREEN_VS,
    fragmentShader: SCREEN_FS,
    transparent: true,
    depthWrite: false,
  });
  const screenGeo = new THREE.PlaneGeometry(GX, GY);
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.visible = false;
  screenMesh.frustumCulled = false;
  scene.add(screenMesh);

  /* ---------- Story update: burst → hero formation, then scroll-driven morphs ---------- */
  const poseA = newPose();
  const poseB = newPose();
  const ctxA: SceneCtx = { t: 0, pixels: null, develop: 0 };
  const ctxB: SceneCtx = { t: 0, pixels: null, develop: 0 };
  const qTmp = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  let morph = 0; // 0–1 progress of the current section-to-section morph

  function updateStory(dt: number) {
    updateSections(dt);
    const last = sections.length - 1;
    const iA = Math.min(last, Math.floor(fS));
    const iB = Math.min(last, iA + 1);
    const frac = fS - iA;
    morph = iA === iB ? 0 : THREE.MathUtils.smoothstep(frac, MORPH_FROM, MORPH_TO);
    const secA = sections[iA];
    const secB = sections[iB];
    placeAnchor(0, secA);
    placeAnchor(1, secB);

    // Video: play only near its section; "develop" the full picture when the section is centred.
    let screenIdx = -1;
    sections.forEach((sec, i) => {
      if (sec.kind !== 'screen') return;
      const near = Math.abs(fS - i) < 1.3;
      mediaFor(sec).setActive(near);
      if (near && (screenIdx < 0 || Math.abs(fS - i) < Math.abs(fS - screenIdx))) screenIdx = i;
    });
    medias.forEach((m) => m.update(time));
    const develop = screenIdx < 0 || reduceMotion ? 0 : 1 - THREE.MathUtils.smoothstep(Math.abs(fS - screenIdx), 0.06, 0.24);

    const ts = reduceMotion ? STILL_TIME : time;
    ctxA.t = ctxB.t = ts;
    ctxA.pixels = secA.kind === 'screen' ? mediaFor(secA).pixels : null;
    ctxB.pixels = secB.kind === 'screen' ? mediaFor(secB).pixels : null;
    ctxA.develop = iA === screenIdx ? develop : 0;
    ctxB.develop = iB === screenIdx ? develop : 0;
    const scA = SCENES[secA.kind];
    const scB = SCENES[secB.kind];

    // The burst flies the board's blocks into the first formation.
    const w = THREE.MathUtils.smoothstep(T, 0.7, 3.0);
    const burst = MORPH_BURST * (reduceMotion ? 0 : 1);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      scA.sample(i, ctxA, poseA);
      toWorld(poseA, 0);
      if (morph > 0) {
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
      }
      if (w < 1) {
        p.vel.multiplyScalar(Math.exp(-1.7 * dt));
        p.phys.addScaledVector(p.vel, dt);
        p.angle += (p.idle + (p.spin - p.idle) * Math.exp(-T * 1.3)) * dt;
        qTmp.setFromAxisAngle(p.axis, p.angle);
        const bs = p.scale * (p.grow ? Math.min(1, T * 3) : 1);
        poseA.p.lerpVectors(p.phys, poseA.p, w);
        poseA.q.slerpQuaternions(qTmp, poseA.q, w);
        poseA.s = THREE.MathUtils.lerp(bs, poseA.s, w);
        poseA.c.lerpColors(p.color, poseA.c, w);
      }
      put(partMesh, i, poseA.p.x, poseA.p.y, poseA.p.z, poseA.s, poseA.c, poseA.q);
    }
    partMesh.count = parts.length;
    partMesh.instanceMatrix.needsUpdate = true;
    if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;

    // The developed video plane sits exactly where the block-pixels are.
    const showPlane = develop > 0.01 && (iA === screenIdx || iB === screenIdx) && w >= 1;
    screenMesh.visible = showPlane;
    if (showPlane) {
      const slot = iA === screenIdx ? 0 : 1;
      const m = mediaFor(sections[screenIdx]);
      screenMat.uniforms.tMap.value = m.texture;
      screenMat.uniforms.uUv.value.copy(m.uv);
      screenMat.uniforms.uOpacity.value = THREE.MathUtils.smoothstep(develop, 0.2, 0.85) * (slot === 0 ? 1 - morph : morph);
      screenMesh.position.copy(anchorPos[slot]);
      screenMesh.quaternion.copy(anchorQuat[slot]);
      screenMesh.scale.setScalar(anchorScale[slot]);
    }

    if (!storyShown && T > STORY_REVEAL_AT) {
      storyShown = true;
      events.onStoryReveal();
    }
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

  let gameDist = 34;
  const gPos = new THREE.Vector3();
  const gLook = new THREE.Vector3();
  const fPos = new THREE.Vector3();
  const fLook = new THREE.Vector3(0, 0, 0);
  const look = new THREE.Vector3();
  function updateCamera(dt: number) {
    eased.lerp(pointer, Math.min(1, dt * 3));
    const g = gameGroup.position;
    gLook.copy(g);
    gPos.set(g.x + 1.8 + eased.x * 0.6, g.y + 1.4 - eased.y * 0.4, g.z + gameDist);
    // Story camera: fixed, with a little pointer parallax and a nudge from scroll speed.
    fPos.set(eased.x * 1.1, -eased.y * 0.7 - THREE.MathUtils.clamp(fVel, -2, 2) * 0.3, STORY_DIST);
    let b = mode === 'game' ? 0 : THREE.MathUtils.smoothstep(T, 0.15, 2.4);
    b = b * b * (3 - 2 * b);
    camera.position.lerpVectors(gPos, fPos, b);
    look.lerpVectors(gLook, fLook, b);
    camera.lookAt(look);
    blockUniforms.uFogNear.value = THREE.MathUtils.lerp(70, STORY_DIST + 3, b);
    blockUniforms.uFogFar.value = THREE.MathUtils.lerp(100, STORY_DIST + 26, b);
  }

  /* ---------- Halftone print pass ---------- */
  const rt = new THREE.WebGLRenderTarget(2, 2, { samples: 4 });
  const post = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: rt.texture },
      uRes: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: dpr },
      uCell: { value: HALFTONE_CELL },
      uMis: { value: 1 },
      uPaper: { value: new THREE.Color(PAPER) },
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
    post.uniforms.uRes.value.set(Math.round(w * dpr), Math.round(h * dpr));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    halfW = halfH * camera.aspect;
    narrow = camera.aspect < 1.15 || w <= 760;
    // Fit the board: about 18 units tall and 11 wide must be visible.
    const k = 2 * Math.tan(THREE.MathUtils.degToRad(15));
    const aspect = w / h;
    const wide = aspect > 1.15 && w > 760;
    const fit = Math.max(18 / k, 11 / (k * aspect));
    gameDist = wide ? fit : fit * 1.22;
    gameGroup.position.set(wide ? Math.min(4, (aspect - 1.15) * 8) : 0, wide ? 0 : -1.8, 0);
  }

  /* ---------- Input ---------- */
  const act = (a: Action) => {
    if (mode !== 'game') return;
    if (a === 'left') board.move(-1);
    else if (a === 'right') board.move(1);
    else if (a === 'rotate') board.rotate();
    else if (a === 'down') board.stepDown();
    else board.hardDrop();
  };
  const KEYS: Record<string, Action> = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'rotate',
    KeyX: 'rotate',
    ArrowDown: 'down',
    Space: 'drop',
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (mode !== 'game') return;
    const a = KEYS[e.code];
    if (!a) return;
    if (e.target instanceof HTMLButtonElement && e.code === 'Space') return;
    e.preventDefault();
    if (a === 'down') board.softDrop = true;
    act(a);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'ArrowDown') board.softDrop = false;
  };

  let swipe: { x: number; y: number; moved: number } | null = null;
  const onDown = (e: PointerEvent) => {
    if (mode === 'game') swipe = { x: e.clientX, y: e.clientY, moved: 0 };
  };
  const onMove = (e: PointerEvent) => {
    if (!swipe) return;
    const steps = Math.trunc((e.clientX - swipe.x) / 32) - swipe.moved;
    for (let i = 0; i < Math.abs(steps); i++) board.move(Math.sign(steps));
    swipe.moved += steps;
  };
  const onUp = (e: PointerEvent) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) board.rotate();
    else if (dy > 50 && Math.abs(dy) > Math.abs(dx)) board.hardDrop();
    swipe = null;
  };

  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  resize();

  /* ---------- Loop ---------- */
  board.reset();
  let last = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    if (mode === 'game') {
      board.step(dt);
      if (mode === 'game') drawGame(dt);
    } else {
      T += dt;
      updateStory(dt);
    }
    updateCamera(dt);
    // The dot screen swells for the burst and at the middle of every morph; the inks separate too.
    const mid = mode === 'game' || reduceMotion ? 0 : Math.sin(Math.PI * morph);
    const swell = mode === 'game' || reduceMotion ? 0 : 0.9 * Math.exp(-T * 4) + MORPH_SWELL * mid;
    post.uniforms.uCell.value = HALFTONE_CELL * (1 + swell);
    post.uniforms.uMis.value = 1 + MORPH_MIS * mid;
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    act,
    skip: () => startExplosion(),
    replay: () => {
      storyShown = false;
      partMesh.visible = false;
      screenMesh.visible = false;
      medias.forEach((m) => m.setActive(false));
      gameGroup.visible = true;
      mode = 'game';
      morph = 0;
      fS = 0;
      T = 0;
      board.reset();
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      geo.dispose();
      frameGeos.forEach((g) => g.dispose());
      panelGeo.dispose();
      quadGeo.dispose();
      blockMat.dispose();
      inkMat.dispose();
      panelMat.dispose();
      post.dispose();
      rt.dispose();
      gameMesh.dispose();
      partMesh.dispose();
      screenGeo.dispose();
      screenMat.dispose();
      medias.forEach((m) => m.dispose());
      renderer.dispose();
    },
  };
}
