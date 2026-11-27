import * as THREE from 'three';
import { HEX, INK } from './palette';
import { GX, GY } from './scenes';

/**
 * A section's moving picture: a muted looping video from /public, or a drawn placeholder
 * when no clip is set or the file is missing. It feeds two things:
 *  - `pixels`: a GX x GY sample that colours the block-pixels,
 *  - `texture`: the full-resolution picture for the video plane.
 */
export class Media {
  readonly pixels = new Uint8ClampedArray(GX * GY * 4).fill(128);
  texture: THREE.Texture;
  /** UV scale and offset that crop the source to the GX:GY screen (object-fit: cover). */
  readonly uv = new THREE.Vector4(1, 1, 0, 0);

  private video: HTMLVideoElement | null = null;
  private fallback: HTMLCanvasElement | null = null;
  private small = document.createElement('canvas');
  private smallCtx: CanvasRenderingContext2D;
  private active = false;

  constructor(src: string | null) {
    this.small.width = GX;
    this.small.height = GY;
    this.smallCtx = this.small.getContext('2d', { willReadFrequently: true })!;
    if (src) {
      const v = document.createElement('video');
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.crossOrigin = 'anonymous';
      v.src = src;
      v.addEventListener('error', () => this.useFallback(), { once: true });
      v.addEventListener('loadedmetadata', () => this.fit(v.videoWidth, v.videoHeight));
      this.video = v;
      this.texture = new THREE.VideoTexture(v);
    } else {
      this.texture = this.useFallback();
    }
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
  }

  setActive(on: boolean) {
    if (on === this.active) return;
    this.active = on;
    if (!this.video) return;
    if (on) this.video.play().catch(() => this.useFallback());
    else this.video.pause();
  }

  update(time: number) {
    if (!this.active) return;
    let src: CanvasImageSource | null = null;
    let w = 0;
    let h = 0;
    if (this.video && this.video.readyState >= 2) {
      src = this.video;
      w = this.video.videoWidth;
      h = this.video.videoHeight;
    } else if (this.fallback) {
      drawPlaceholder(this.fallback, time);
      this.texture.needsUpdate = true;
      src = this.fallback;
      w = this.fallback.width;
      h = this.fallback.height;
    }
    if (!src || !w || !h) return;
    // Same cover crop as the plane's UVs.
    const sw = w * this.uv.x;
    const sh = h * this.uv.y;
    this.smallCtx.drawImage(src, w * this.uv.z, h * (1 - this.uv.w - this.uv.y), sw, sh, 0, 0, GX, GY);
    this.pixels.set(this.smallCtx.getImageData(0, 0, GX, GY).data);
  }

  dispose() {
    this.video?.pause();
    this.video?.removeAttribute('src');
    this.video?.load();
    this.texture.dispose();
  }

  private fit(w: number, h: number) {
    const target = GX / GY;
    const a = w / h;
    if (a > target) this.uv.set(target / a, 1, (1 - target / a) / 2, 0);
    else this.uv.set(1, a / target, 0, (1 - a / target) / 2);
  }

  private useFallback(): THREE.Texture {
    if (this.fallback) return this.texture;
    if (this.video) console.warn(`[media] ${this.video.src} did not load; showing the placeholder.`);
    this.video = null;
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 240;
    this.fallback = c;
    drawPlaceholder(c, 0);
    const old = this.texture as THREE.Texture | undefined;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    old?.dispose();
    this.fit(c.width, c.height);
    return this.texture;
  }
}

/** A looping stand-in until a real clip is dropped into /public/videos. */
function drawPlaceholder(c: HTMLCanvasElement, t: number) {
  const g = c.getContext('2d')!;
  const { width: w, height: h } = c;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  for (let k = 0; k < 4; k++) {
    const x = w * (0.5 + 0.38 * Math.sin(t * (0.35 + k * 0.11) + k * 1.9));
    const y = h * (0.5 + 0.32 * Math.cos(t * (0.29 + k * 0.07) + k * 2.7));
    const r = h * (0.22 + 0.08 * Math.sin(t * 0.8 + k));
    g.fillStyle = HEX[(k * 2 + 1) % HEX.length];
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // A scanning bar, so the loop reads as "playback".
  const bx = ((t * 60) % (w + 80)) - 40;
  g.fillStyle = INK;
  g.globalAlpha = 0.85;
  g.fillRect(bx, 0, 18, h);
  g.globalAlpha = 1;
  g.font = '600 30px ui-monospace, Menlo, monospace';
  g.textAlign = 'center';
  g.fillText('your clip here', w / 2, h / 2 + 10);
}
