import * as THREE from 'three';

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const remap = (a, b, x) => clamp01((x - a) / (b - a));

/** Small seeded generator: shapes look the same on every visit. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();

/** Quaternion whose local X follows `x` and whose local Y is as close to `y` as possible. */
export function basisQuat(x, y) {
  _x.set(...x).normalize();
  _z.crossVectors(_x, _y.set(...y)).normalize();
  _y.crossVectors(_z, _x).normalize();
  _m.makeBasis(_x, _y, _z);
  _q.setFromRotationMatrix(_m);
  return [_q.x, _q.y, _q.z, _q.w];
}

export function eulerQuat(x, y, z) {
  _q.setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
  return [_q.x, _q.y, _q.z, _q.w];
}

export const ID = [0, 0, 0, 1];

/** Catmull-Rom through points of any dimension; t in 0..1. */
export function curve(points) {
  const n = points.length - 1;
  return (t) => {
    const f = clamp01(t) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(n, i + 2)];
    return p1.map((_, k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u));
  };
}

/** Interleaves coordinates so that blocks close in space stay close in order. */
export function morton(x, y, z, min, size) {
  const q = (v, m) => Math.max(0, Math.min(63, Math.floor(((v - m) / size) * 64)));
  let a = q(x, min[0]), b = q(y, min[1]), c = q(z, min[2]), r = 0;
  for (let i = 5; i >= 0; i--) r = r * 8 + (((a >> i) & 1) << 2 | ((b >> i) & 1) << 1 | ((c >> i) & 1));
  return r;
}
