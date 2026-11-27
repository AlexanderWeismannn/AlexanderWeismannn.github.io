import * as THREE from 'three';

/**
 * A box with rounded edges: a subdivided box whose vertices are pulled onto a rounded shell.
 * Matches the Blender block (1 x 1 x 1, Bevel modifier with several segments).
 * Swap this for the exported .glb once the Blender asset is final.
 */
export function roundedBox(size: number, radius: number, segments: number): THREE.BufferGeometry {
  const N = segments * 2 + 2;
  const geo = new THREE.BoxGeometry(1, 1, 1, N, N, N);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const inner = size / 2 - radius;
  const a = 2 / N;
  const remap = (c: number) => {
    const t = Math.abs(c) * 2;
    const g = t <= a ? (t / a) * inner : inner + ((t - a) / (1 - a)) * radius;
    return Math.sign(c) * g;
  };
  const clamp = (v: number) => Math.max(-inner, Math.min(inner, v));
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.set(remap(pos.getX(i)), remap(pos.getY(i)), remap(pos.getZ(i)));
    q.set(clamp(p.x), clamp(p.y), clamp(p.z));
    d.subVectors(p, q);
    if (d.lengthSq() > 1e-12) {
      d.normalize();
      p.copy(q).addScaledVector(d, radius);
      nor.setXYZ(i, d.x, d.y, d.z);
    }
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeBoundingSphere();
  return geo;
}
