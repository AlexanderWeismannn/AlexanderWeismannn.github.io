/** Block shader: a sky-lit pastel gradient. Lighting is faked, so it costs almost nothing per block. */
export const BLOCK_VS = /* glsl */ `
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
  gl_FragColor = vec4(col, 1.0);
}`;

export const QUAD_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/**
 * Riso halftone print pass: one rotated dot screen per ink channel (15°, 75°, 45°),
 * with the green channel slightly off register. Bare paper stays clean.
 * uMis scales the misregistration: 1 at rest, higher while sections morph (ink separation).
 */
export const HALFTONE_FS = /* glsl */ `
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uDpr;
uniform float uCell;
uniform float uMis;
uniform vec3 uPaper;
varying vec2 vUv;

float dotScreen(vec2 fc, float ang, float cell, float cov) {
  float s = sin(ang), c = cos(ang);
  vec2 g = fract(mat2(c, -s, s, c) * fc / cell) - 0.5;
  float r = sqrt(clamp(cov, 0.0, 1.0)) * 0.62;
  return (1.0 - smoothstep(r - 0.06, r + 0.06, length(g))) * smoothstep(0.0, 0.06, r);
}

void main() {
  vec3 col = texture2D(tScene, vUv).rgb;
  vec2 fc = gl_FragCoord.xy / uDpr;
  // Green sits slightly off register; uMis > 1 pulls the inks apart during transitions.
  vec2 px = uDpr / uRes;
  vec2 off = vec2(1.5, -1.0) * uMis * px;
  vec2 offR = vec2(-0.8, 0.6) * (uMis - 1.0) * px;
  vec3 src = vec3(texture2D(tScene, vUv + offR).r, texture2D(tScene, vUv + off).g, col.b);
  vec3 cov = (uPaper - src) / max(uPaper, vec3(0.001));
  vec3 dots = vec3(
    dotScreen(fc, 0.2618, uCell, cov.r),
    dotScreen(fc, 1.3090, uCell, cov.g),
    dotScreen(fc, 0.7854, uCell, cov.b));
  vec3 ht = uPaper * (vec3(1.0) - dots);
  gl_FragColor = vec4(mix(ht, src, 0.15), 1.0);
}`;


/**
 * The developed video plane: the clip mapped onto the palette ramp (see RAMP in scenes.ts),
 * so footage prints in the site's inks. The halftone pass then screens it like everything else.
 */
export const SCREEN_VS = /* glsl */ `
uniform vec4 uUv;
varying vec2 vUv;
void main() {
  vUv = uv * uUv.xy + uUv.zw;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const SCREEN_FS = /* glsl */ `
uniform sampler2D tMap;
uniform float uOpacity;
uniform vec3 uRamp[5];
uniform float uStops[5];
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 col = uRamp[4];
  for (int k = 1; k < 5; k++) {
    if (l <= uStops[k]) {
      float f = clamp((l - uStops[k - 1]) / (uStops[k] - uStops[k - 1]), 0.0, 1.0);
      col = mix(uRamp[k - 1], uRamp[k], f);
      break;
    }
  }
  gl_FragColor = vec4(col, uOpacity);
}`;
