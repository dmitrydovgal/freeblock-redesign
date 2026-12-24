import { Formation } from '../blocks.js';
import { KIND } from '../shaders.js';
import { basisQuat, curve, lerp, smooth } from '../util.js';

/*
 * The FreeBlock heron, modelled feather by feather.
 * Axes: +X beak, +Y up, +-Z wings. Wings are stored flat (span along Z) and the
 * vertex shader bends them, so one shape gives every phase of the wing beat.
 */
const SHZ = 0.42, SHY = 0.34; // shoulder, must match shaders.js

const spine = curve([
  // x, y, radius
  [-2.05, -0.2, 0.1], [-1.62, -0.14, 0.24], [-1.1, -0.08, 0.42], [-0.45, 0.0, 0.58], [0.25, 0.06, 0.63], [0.88, 0.14, 0.53],
  [1.32, 0.25, 0.35], [1.72, 0.39, 0.225], [2.16, 0.54, 0.178], [2.6, 0.7, 0.182], [2.95, 0.83, 0.235], [3.27, 0.85, 0.225], [3.52, 0.79, 0.14],
]);

function leadingEdge(u) {
  // forward to the wrist (u ~ 2.3), then swept back towards the tip
  const a = lerp(0.72, 1.28, smooth(0, 2.3, u));
  return u < 2.3 ? a : a - Math.pow((u - 2.3) / 2.6, 1.7) * 0.95;
}

/**
 * @param {object} o
 * @param {number} o.d block pitch; bigger means fewer blocks
 * @param {number} [o.explode] 0..1 pulls the bird apart into its parts
 * @param {boolean} [o.debris] blocks torn off by the wind
 */
export function bird(rand, { d = 0.1, explode = 0, debris = true, legs = true } = {}) {
  const f = new Formation(KIND.BIRD, [0.9, -0.05, 0, 0]);
  const ex = explode;

  /* ---------- body, neck, head ---------- */
  const len = 5.7, rows = Math.round(len / d);
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const [x, y, r] = spine(t);
    const [x2, y2, r2] = spine(Math.min(1, t + 0.01));
    const slope = Math.atan2(y2 - y, x2 - x), flare = Math.atan2(r2 - r, Math.hypot(x2 - x, y2 - y));
    // exploded view: the body opens into rings
    const ring = Math.floor(i / 4);
    const shift = ex * ((ring - rows / 8) * 0.17);
    const swell = 1 + ex * (0.18 + 0.12 * (ring % 2));
    const n = Math.max(5, Math.round((2 * Math.PI * r) / d)); // same count whether exploded or not
    for (let k = 0; k < n; k++) {
      const a = ((k + (i % 2) * 0.5) / n) * Math.PI * 2;
      const ny = Math.cos(a), nz = Math.sin(a);
      const h = d * (0.7 + 0.75 * rand() * rand());
      const R = r * swell + h * 0.25;
      const nrm = [-Math.sin(slope) * ny - Math.sin(flare) * 0.6, Math.cos(slope) * ny, nz];
      const p = [x + shift - Math.sin(slope) * ny * R, y + Math.cos(slope) * ny * R * 1.02, nz * R * 0.94];
      const tone = rand() < 0.03 ? 2 : 0;
      f.add(p, basisQuat([Math.cos(slope), Math.sin(slope), 0], nrm), [d * 0.93, h, Math.min(d * 1.05, ((2 * Math.PI * R) / n) * 0.93)], tone);
    }
  }
  // beak: two tapering mandibles
  const beak = Math.round(1.55 / (d * 0.8));
  for (let i = 0; i <= beak; i++) {
    const t = i / beak, w = lerp(0.13, 0.02, Math.pow(t, 0.8));
    const x = 3.6 + t * 1.55 + ex * 0.9, y = 0.74 - t * 0.34 - t * t * 0.1;
    for (const s of [1, -1]) f.add([x, y + s * w * 0.36, 0], basisQuat([1, -0.27 - t * 0.12, 0], [0, 1, 0]), [d * 0.86, w * 0.72, w * 1.25], s > 0 ? 1 : 2);
  }
  // eyes
  for (const s of [1, -1]) f.add([3.16 + ex * 0.55, 0.92, s * 0.215], basisQuat([1, -0.1, 0], [0, 1, 0]), [0.085, 0.085, 0.06], 1);

  /* ---------- tail ---------- */
  for (let j = -4; j <= 4; j++) {
    const a = j * 0.105;
    feather(f, rand, {
      base: [-1.72 - ex * 0.7, -0.1 - Math.abs(j) * 0.012, j * 0.055 * (1 + ex)], dir: [-Math.cos(a), -0.16, Math.sin(a)], up: [-0.16, 1, 0],
      len: 1.35 - Math.abs(j) * 0.05, wid: 0.2, d, bone: 0, gap: ex * 0.55, tone: j % 2 ? 0 : 2, cols: 2,
    });
  }
  /* ---------- legs trail behind, as in the logo ---------- */
  if (legs) for (const s of [1, -1]) {
    const n = Math.round(2.4 / (d * 1.1));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const x = -1.15 - t * 2.35 - ex * 0.6, y = -0.42 - t * 0.66 + Math.sin(t * Math.PI) * 0.1, z = s * (0.15 - 0.05 * t);
      f.add([x, y, z], basisQuat([1, 0.27, 0], [0, 1, 0]), [d * 1.02, 0.05 + 0.03 * (t < 0.1 || (t > 0.45 && t < 0.52)), 0.05], 1);
    }
    for (let i = 0; i < 6; i++) f.add([-3.55 - i * 0.07 - ex * 0.6, -1.08 - i * 0.035, s * (0.1 + (i % 3) * 0.028)], basisQuat([1, 0.45, 0], [0, 1, 0]), [0.12, 0.035, 0.03], 1);
  }

  /* ---------- wings ---------- */
  for (const s of [1, -1]) {
    // primaries: ten separate fingers fanning out from the hand
    for (let k = 0; k < 10; k++) {
      const t = k / 9;
      const u = lerp(2.25, 3.5, Math.pow(t, 0.85));
      const a = lerp(0.36, 1.5, Math.pow(t, 0.92)); // 0 = straight back, PI/2 = along the span
      feather(f, rand, {
        base: [leadingEdge(u) - 0.24 - 0.12 * (1 - t), SHY - 0.012 - k * 0.006 + ex * 0.1, s * (SHZ + u + ex * 0.35)],
        dir: [-Math.cos(a), 0, s * Math.sin(a)], up: [0, 1, 0],
        len: lerp(1.95, 2.55, Math.sin(Math.PI * Math.min(1, t * 0.72 + 0.12))), wid: 0.225, d, bone: 1, gap: ex * 0.5 + ex * 0.22 * (k % 2), tip: true, cols: 3, tone: k === 9 ? 2 : 0, curl: 0.1,
      });
    }
    // secondaries
    const nS = 13;
    for (let k = 0; k < nS; k++) {
      const t = k / (nS - 1), u = lerp(0.12, 2.28, t), a = lerp(0.02, 0.36, t * t);
      feather(f, rand, {
        base: [leadingEdge(u) - 0.42, SHY - 0.004 * k, s * (SHZ + u + ex * 0.2)],
        dir: [-Math.cos(a), 0, s * Math.sin(a)], up: [0, 1, 0],
        len: lerp(1.62, 1.86, Math.sin(t * Math.PI)), wid: 0.215, d, bone: 1, gap: ex * 0.34 + ex * 0.16 * (k % 2), cols: 2, tone: 0, curl: 0.13,
      });
    }
    // coverts: three overlapping rows of short plates
    for (const [row, off, l, w, lift, tn] of [[0, 0.34, 0.86, 0.2, 0.045, 0], [1, 0.22, 0.56, 0.17, 0.085, 0], [2, 0.1, 0.34, 0.15, 0.12, 2]]) {
      const n = Math.round(3.35 / (w * 0.93));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, u = lerp(0.02, 3.45, t), a = lerp(0, 1.05, smooth(1.6, 3.45, u) * (0.5 + 0.5 * t));
        feather(f, rand, {
          base: [leadingEdge(u) - off * lerp(1, 0.62, t) + ex * 0.16 * (row + 1), SHY + lift + ex * 0.34 * (row + 1), s * (SHZ + u * (1 + ex * 0.06))],
          dir: [-Math.cos(a), 0, s * Math.sin(a)], up: [0, 1, 0], len: l * lerp(1, 0.86, t), wid: w, d: d * 0.96, bone: 1, gap: 0, cols: 2, tone: tn && rand() < 0.35 ? 2 : 0, curl: 0.05,
        });
      }
    }
    // leading edge: the arm itself
    const nA = Math.round(3.75 / (d * 0.9));
    for (let i = 0; i < nA; i++) {
      const u = (i / nA) * 3.72, x = leadingEdge(u), sl = (leadingEdge(u + 0.02) - x) / 0.02;
      const w = lerp(0.24, 0.1, i / nA);
      for (let c = 0; c < 3; c++) f.add([x + 0.02 - c * d * 0.85 + ex * 0.72, SHY + 0.1 - Math.abs(c - 0.8) * 0.035 + ex * 0.5, s * (SHZ + u * (1 + ex * 0.06))], basisQuat([1, 0, -s * sl * 0.9], [0, 1, 0]), [d * 0.82, w * (0.7 + 0.5 * rand()), d * 0.86], 0, 1);
    }
  }

  /* ---------- debris ---------- */
  if (debris) for (let i = 0; i < 420; i++) {
    const u = rand() * 5, s = rand() < 0.5 ? -1 : 1, z = 0.03 + 0.09 * rand();
    f.add([leadingEdge(Math.min(u, 4.6)) - 1.7 - rand() * 0.5, lerp(0.4, 2.7, rand() * (u / 5)), s * lerp(0.3, 3.4, u / 5)], basisQuat([1, rand(), rand()], [0, 1, rand()]), [z, z, z], rand() < 0.25 ? 2 : 0, -1);
  }
  return f;
}

/** One feather: a vane of small overlapping plates with a raised shaft. */
function feather(f, rand, { base, dir, up, len, wid, d, bone, gap = 0, tip = false, cols = 2, tone = 0, curl = 0.1 }) {
  const l = Math.hypot(...dir), dx = dir[0] / l, dy = dir[1] / l, dz = dir[2] / l;
  // side vector = up x dir
  const sx = up[1] * dz - up[2] * dy, sy = up[2] * dx - up[0] * dz, sz = up[0] * dy - up[1] * dx;
  const rows = Math.max(2, Math.round(len / d));
  for (let i = 0; i < rows; i++) {
    const t = (i + 0.5) / rows;
    const prof = tip ? Math.min(1, 0.62 + t * 1.6) * Math.sqrt(Math.max(0.02, 1 - Math.pow(Math.max(0, (t - 0.7) / 0.3), 2.4))) * (t > 0.4 ? 0.92 : 1)
      : Math.min(1, 0.7 + t) * Math.sqrt(Math.max(0.04, 1 - Math.pow(Math.max(0, (t - 0.8) / 0.2), 2)));
    const w = wid * prof, cw = w / cols;
    const drop = -curl * t * t;
    for (let c = 0; c < cols; c++) {
      const o = (c - (cols - 1) / 2) * cw;
      const shaft = cols === 3 && c === 1;
      const along = t * len + gap;
      f.add(
        [base[0] + dx * along + sx * o, base[1] + dy * along + sy * o + drop + (shaft ? 0.012 : 0) + (rand() - 0.5) * 0.012, base[2] + dz * along + sz * o],
        basisQuat([dx, dy - 2 * curl * t * 0.55 + 0.09, dz], up),
        [d * 0.96, shaft ? 0.05 : 0.034, cw * 0.93], tone === 0 && rand() < 0.02 ? 2 : tone, bone,
      );
    }
  }
}
