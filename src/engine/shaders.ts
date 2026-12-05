import { WATER } from './palette';

/**
 * Block shader: a sky-lit pastel gradient. Lighting is faked, so it costs almost nothing per block.
 * Alpha carries each block's glow (aGlow: photophores, lures), which the deep print lights up.
 */
export const BLOCK_VS = /* glsl */ `
attribute float aGlow;
varying float vGlow;
varying vec3 vN;
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vColor;
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    n = mat3(instanceMatrix) * n;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0);
  #endif
  vGlow = aGlow;
  vec4 w = modelMatrix * p;
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * n);
  vLocal = position;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const BLOCK_FS = /* glsl */ `
uniform vec3 uShadowTint;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
varying float vGlow;
varying vec3 vN;
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vColor;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 L = normalize(vec3(0.55, 0.75, 0.35));
  vec3 base = vColor;

  // Lighter tint facing up, tinted shade facing down.
  float up = n.y * 0.5 + 0.5;
  vec3 lit = mix(base, vec3(1.0), 0.16);
  vec3 shade = mix(base * uShadowTint, base * base, 0.45);
  vec3 col = mix(shade, lit, smoothstep(0.05, 0.95, up));
  col *= mix(0.86, 1.04, dot(n, L) * 0.5 + 0.5);

  // Pale rim.
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  col += fres * 0.08;

  // Slight darkening where the bevels meet, to separate touching blocks.
  vec3 a = smoothstep(vec3(0.36), vec3(0.48), abs(vLocal));
  col *= 1.0 - 0.08 * clamp(a.x * a.y + a.y * a.z + a.z * a.x, 0.0, 1.0);

  float fog = smoothstep(uFogNear, uFogFar, length(cameraPosition - vWorld));
  col = mix(col, uFogColor, fog);
  gl_FragColor = vec4(col, vGlow * (1.0 - fog));
}`;

export const QUAD_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const NOISE = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int k = 0; k < 5; k++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}`;

/**
 * Scene → pigment density (rgb) and amount (a), averaged down to quarter resolution.
 * Near the surface the amount is the ink coverage (for the wash); in the deep it is the light
 * the blocks give off (for the glow halo), led by the glow channel.
 */
export const PIGMENT_FS = /* glsl */ `
uniform sampler2D tScene;
uniform vec2 uTexel;
uniform vec3 uPaper;
uniform float uDeep;
varying vec2 vUv;
vec4 pig(vec2 uv) {
  vec4 c = texture2D(tScene, uv);
  vec3 d = clamp((uPaper - c.rgb) / max(uPaper, vec3(0.001)), 0.0, 1.0);
  float cov = max(d.r, max(d.g, d.b));
  return vec4(d, mix(cov, max(cov * 0.4, c.a), uDeep));
}
void main() {
  vec2 o = uTexel * 0.5;
  gl_FragColor = 0.25 * (pig(vUv + vec2(-o.x, -o.y)) + pig(vUv + vec2(o.x, -o.y)) + pig(vUv + vec2(-o.x, o.y)) + pig(vUv + vec2(o.x, o.y)));
}`;

/** Separable 9-tap blur; uDir is the step in UV. */
export const BLUR_FS = /* glsl */ `
uniform sampler2D tMap;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec4 s = texture2D(tMap, vUv) * 0.2270;
  s += (texture2D(tMap, vUv + uDir * 1.385) + texture2D(tMap, vUv - uDir * 1.385)) * 0.3162;
  s += (texture2D(tMap, vUv + uDir * 3.231) + texture2D(tMap, vUv - uDir * 3.231)) * 0.0703;
  gl_FragColor = s;
}`;

/**
 * Print pass. Three layers on the paper, in order:
 * 1. Tide: watercolour washes laid across the page, each with a dried hard edge and granulated pigment.
 *    The lines live in page space and rise at TIDE_PARALLAX of the scroll speed, so the reader sinks
 *    through them. A line fades in at the bottom of the screen and out at the top, so the stack keeps
 *    the same depth however far the page scrolls.
 * 2. Wash: the blurred scene (tWash) as an irregular wet shape round the blocks, pigment pooled at its
 *    dried edge (uEdge).
 * 3. Riso halftone on top: one rotated dot screen per ink channel (15°, 75°, 45°), green off register.
 *    uMis scales the misregistration: 1 at rest, higher while sections morph (ink separation).
 * The dive (uDark, 0 surface → 1 abyss) tints the paper with the water colour (uWater stops), and
 * with depth the print turns from ink on paper into light in the dark: the blocks glow in two
 * fluorescent inks with a halo, and glowing blocks (scene alpha) burn in a white core screen.
 */
export const HALFTONE_FS = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tWash;
uniform vec2 uRes;
uniform float uDpr;
uniform float uCell;
uniform float uMis;
uniform vec3 uPaper;
uniform float uTime;
uniform float uWash;
uniform float uEdge;
uniform float uScroll;
uniform float uTide;
uniform float uGrain;
uniform vec3 uTideA;
uniform vec3 uTideB;
uniform float uDark;
uniform vec3 uWater[${WATER.length}];
uniform float uWaterAt[${WATER.length}];
uniform vec3 uGlowA;
uniform vec3 uGlowB;
uniform vec3 uGlowCore;
varying vec2 vUv;
${NOISE}

vec3 waterAt(float d) {
  vec3 col = uWater[${WATER.length - 1}];
  for (int k = 1; k < ${WATER.length}; k++) {
    if (d <= uWaterAt[k]) {
      col = mix(uWater[k - 1], uWater[k], clamp((d - uWaterAt[k - 1]) / (uWaterAt[k] - uWaterAt[k - 1]), 0.0, 1.0));
      break;
    }
  }
  return col;
}

const float TIDE_GAP = 0.26;      // space between lines, in screen heights
const float TIDE_PARALLAX = 0.45; // lines move at this share of the scroll speed

float dotScreen(vec2 fc, float ang, float cell, float cov) {
  float s = sin(ang), c = cos(ang);
  vec2 g = fract(mat2(c, -s, s, c) * fc / cell) - 0.5;
  float r = sqrt(clamp(cov, 0.0, 1.0)) * 0.62;
  return (1.0 - smoothstep(r - 0.06, r + 0.06, length(g))) * smoothstep(0.0, 0.06, r);
}

void main() {
  vec2 fc = gl_FragCoord.xy / uDpr;
  float aspect = uRes.x / uRes.y;
  // Light comes from above: the top of the screen is a little shallower than the bottom.
  vec3 water = waterAt(clamp(uDark + 0.1 * (0.5 - vUv.y), 0.0, 1.0));
  float deep = smoothstep(0.4, 0.78, uDark); // 0 = ink on paper, 1 = light in the dark
  float tide = uTide * (1.0 - smoothstep(0.3, 0.7, uDark)); // no sunlit washes below the twilight
  float washAmt = uWash * (1.0 - deep);
  vec3 paint = vec3(1.0);
  float gran = noise(fc * 0.55) * 0.55 + fbm(fc * 0.06) * 0.45; // pigment settling in the paper tooth

  if (tide > 0.0) {
    paint *= 1.0 - 0.025 * uGrain * (fbm(fc * 0.3) - 0.5);
    float rise = uScroll * TIDE_PARALLAX;
    float first = floor((rise - 0.1) / TIDE_GAP);
    for (int k = 0; k < 6; k++) {
      float id = first + float(k);
      float base = id * TIDE_GAP - rise + 0.1; // screen height of this line, 0 bottom … 1 top
      float line = base + 0.07 * (fbm(vec2(vUv.x * aspect * 1.6 + id * 11.0 + uTime * 0.012, id * 3.0)) - 0.5);
      float fade = smoothstep(-0.12, 0.08, base) * (1.0 - smoothstep(0.7, 0.92, base));
      float below = smoothstep(line + 0.003, line - 0.003, vUv.y);
      float rim = exp(-(line - vUv.y) * 55.0) * below;
      float p = (below * 0.13 + rim * 0.22) * fade;
      p *= mix(1.0, 0.45 + 1.1 * gran, uGrain);
      float tone = 0.5 + 0.5 * sin(id * 2.1);
      paint *= mix(vec3(1.0), mix(uTideA, uTideB, tone), clamp(p * tide, 0.0, 1.0));
    }
  }

  vec4 w = texture2D(tWash, vUv);
  if (washAmt > 0.0) {
    vec2 q = vUv * vec2(aspect, 1.0);
    vec2 warp = (vec2(fbm(q * 3.0 + uTime * 0.03), fbm(q * 3.0 + 7.3 - uTime * 0.03)) - 0.5) * 0.03;
    w = texture2D(tWash, vUv + warp);
    vec3 hue = w.rgb / max(w.a, 0.001);
    const float th = 0.07; // coverage where the wet shape starts
    float wet = smoothstep(th, th + 0.015, w.a + (fbm(q * 11.0) - 0.5) * 0.06);
    float inner = smoothstep(th, th + 0.4, w.a);
    float dens = wet * (0.22 + 0.32 * inner) + uEdge * wet * (1.0 - inner) * 0.85;
    dens *= mix(1.0, 0.5 + gran, uGrain);
    paint *= vec3(1.0) - hue * clamp(dens * washAmt, 0.0, 1.0);
  }

  // Green sits slightly off register; uMis > 1 pulls the inks apart during transitions.
  vec2 px = uDpr / uRes;
  vec2 off = vec2(1.5, -1.0) * uMis * px;
  vec2 offR = vec2(-0.8, 0.6) * (uMis - 1.0) * px;
  vec4 here = texture2D(tScene, vUv);
  vec3 src = vec3(texture2D(tScene, vUv + offR).r, texture2D(tScene, vUv + off).g, here.b);
  vec3 cov = (uPaper - src) / max(uPaper, vec3(0.001));
  vec3 surface = vec3(0.0);
  if (deep < 1.0) {
    vec3 dots = vec3(
      dotScreen(fc, 0.2618, uCell, cov.r),
      dotScreen(fc, 1.3090, uCell, cov.g),
      dotScreen(fc, 0.7854, uCell, cov.b));
    vec3 ht = uPaper * (vec3(1.0) - dots);
    surface = water * paint * mix(ht, src, 0.15);
  }
  vec3 lit = water;
  if (deep > 0.0) {
    // Dark blues glow violet, light blues aqua. The glow follows where a block is more than how it
    // is shaded, so dark side faces and bevels do not burn out as bright seams.
    float amount = max(cov.r, max(cov.g, cov.b));
    float bright = clamp(smoothstep(0.04, 0.3, amount) * 0.34 + amount * 0.12 + here.a, 0.0, 1.0);
    vec3 ink = mix(uGlowA, uGlowB, clamp((cov.g - 0.4) * 2.5, 0.0, 1.0));
    float dA = dotScreen(fc, 0.7854, uCell, bright);
    float dB = dotScreen(fc + off / px * 0.5, 0.2618, uCell, bright * 0.55);
    float dCore = dotScreen(fc, 1.3090, uCell * 0.8, here.a * 0.6);
    vec3 haloInk = mix(uGlowA, uGlowB, 0.35);
    lit += ink * dA * (0.35 + 0.65 * bright);
    lit += uGlowB * dB * 0.35;
    lit += mix(ink, uGlowCore, here.a) * dCore * 0.7; // glowing blocks burn toward white
    lit += ink * bright * 0.12;
    lit += haloInk * w.a * 0.7;
  }
  gl_FragColor = vec4(mix(surface, lit, deep), 1.0);
}`;
