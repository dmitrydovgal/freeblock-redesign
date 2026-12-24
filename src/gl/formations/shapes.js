import { Formation } from '../blocks.js';
import { KIND } from '../shaders.js';
import { basisQuat, eulerQuat, ID, lerp } from '../util.js';
import glyphs from '../../data/glyphs.json';

const pick = (rand, list) => list[Math.floor(rand() * list.length)];

/**
 * Free-floating blocks that keep a scene alive. They carry bone -1.
 * `clear` = [azimuth, side, limit] keeps them off the part of the screen where
 * the text stands: side -1 is left, 1 is right, seen from that azimuth.
 */
export function dust(f, rand, n, [rx, ry, rz], { c = [0, 0, 0], hole = 0, size = [0.03, 0.13], tones = [0, 0, 2], clear } = {}) {
  const [az, side, limit] = clear || [0, 0, 1], ca = Math.cos((az * Math.PI) / 180), sa = Math.sin((az * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    let p, g = 0;
    do p = [(rand() * 2 - 1) * rx, (rand() * 2 - 1) * ry, (rand() * 2 - 1) * rz]; while ((Math.hypot(...p) < hole || side * (p[0] * ca - p[2] * sa) > limit) && ++g < 20);
    const s = lerp(size[0], size[1], Math.pow(rand(), 2.2));
    f.add([p[0] + c[0], p[1] + c[1], p[2] + c[2]], eulerQuat(rand() * 6, rand() * 6, rand() * 6), [s, s, s], pick(rand, tones), -1);
  }
  return f;
}

/**
 * THE BLOCK: three nested shells (MVP, launch, growth) with one corner of the
 * outer ones pulled away, so all three stages are visible at once.
 */
export function nestedCube(rand, { k = 1 } = {}) {
  const f = new Formation(KIND.STATIC);
  const shell = (size, n, tone, alt, cut, pull, keep = 1) => {
    const p = size / n, h = (n - 1) / 2;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
      const nx = x === 0 ? -1 : x === n - 1 ? 1 : 0, ny = y === 0 ? -1 : y === n - 1 ? 1 : 0, nz = z === 0 ? -1 : z === n - 1 ? 1 : 0;
      if (!nx && !ny && !nz) continue;
      const out = p * 0.55 * Math.pow(rand(), 5);
      let q = [(x - h) * p + nx * out, (y - h) * p + ny * out, (z - h) * p + nz * out];
      const inCut = x >= n * cut && y >= n * cut && z >= n * cut;
      let s = p * 0.985, o = ID;
      if (inCut) {
        if (rand() > keep) continue;
        const c0 = (n * cut - h) * p, far = 1.25 + 1.5 * Math.pow(rand(), 1.6);
        q = q.map((v) => c0 + (v - c0) * far + pull);
        s = p * lerp(0.5, 1, rand());
        o = eulerQuat((far - 1.2) * rand() * 1.2, (far - 1.2) * rand(), 0);
      }
      f.add(q, o, [s, s, s], rand() < 0.025 ? alt : tone);
    }
  };
  shell(5.0, Math.round(26 * k), 0, 2, 0.4, 0.5, 0.5);
  shell(3.2, Math.round(17 * k), 2, 0, 0.46, 0.2, 0.32);
  shell(1.5, Math.round(9 * k), 1, 1, 2, 0);
  return dust(f, rand, 260, [7, 5, 5], { hole: 4.4, clear: [42, -1, 3.4] });
}

/** Square corridor of blocks along -Z; the camera shoots through it. */
export function tunnel(rand, { count, from = 8, to = -62 } = {}) {
  const f = new Formation(KIND.TUNNEL, [1, 0, 0, 0]);
  for (let i = 0; i < count; i++) {
    const t = Math.pow(rand(), 0.85), z = lerp(from, to, t);
    const a = rand() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const m = Math.pow(Math.pow(Math.abs(c), 5) + Math.pow(Math.abs(s), 5), -0.2); // rounded square
    const R = lerp(2.25, 3.4, Math.pow(rand(), 1.4)) + t * 0.5;
    const w = lerp(0.14, 0.46, rand() * rand()), len = lerp(0.2, 2.1, rand() * rand());
    f.add([c * m * R, s * m * R, z], basisQuat([0, 0, 1], [c, s, 0]), [len, lerp(0.1, 0.7, rand()), w], rand() < 0.07 ? 1 : rand() < 0.22 ? 2 : 0);
  }
  return f;
}

/** Numbers as architecture: every glyph cell is a stack of blocks. */
export function digits(rand, text, { height = 5.6, depth = 5, gap = 2, spread = 0, clear = [0, -1, 4.6] } = {}) {
  const f = new Formation(KIND.DIGITS, [1, 0, 0, 0]);
  const gs = [...text].map((ch) => glyphs[ch]);
  const p = height / 30, total = gs.reduce((s, g) => s + g[0].length, 0) + gap * (gs.length - 1);
  let ox = -total / 2;
  gs.forEach((g, gi) => {
    const W = g[0].length, H = g.length, on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && g[y][x] === '#';
    const lift = (gi - (gs.length - 1) / 2) * spread;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!on(x, y)) continue;
      const edge = !on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1);
      const relief = Math.pow(rand(), 6) * 0.42;
      for (let d = 0; d < depth; d++) {
        const front = d === depth - 1, back = d === 0;
        if (!edge && !front && !back) continue;
        const z = (d - (depth - 1) / 2) * p + (front ? relief / 2 : 0);
        const tone = front ? (rand() < 0.012 ? 1 : rand() < 0.03 ? 2 : 0) : rand() < 0.03 ? 2 : 0;
        f.add([(ox + x + 0.5) * p, (H / 2 - y - 0.5) * p, z + lift], ID, [p * 0.99, p * 0.99, p * 0.99 + (front ? relief : 0)], tone);
      }
    }
    ox += W + gap;
  });
  return dust(f, rand, 340, [9, 4.5, 4], { hole: 3.6, tones: [0, 0, 2, 1], clear });
}

/** A living sphere for the AI block: the shader makes it breathe. */
export function orb(rand, { count, r = 2.55 } = {}) {
  const f = new Formation(KIND.ORB, [0.6, 0, 0, 0]);
  const g = Math.PI * (3 - Math.sqrt(5));
  const layer = (n, R, s, tone) => {
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2, q = Math.sqrt(1 - y * y), a = g * i;
      const d = [Math.cos(a) * q, y, Math.sin(a) * q];
      // local Z looks outwards: the shader stretches it into spikes
      const side = Math.abs(d[1]) > 0.98 ? [1, 0, 0] : [d[2], 0, -d[0]];
      const l = Math.hypot(...side), x = side.map((v) => v / l);
      const up = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]];
      f.add(d.map((v) => v * R), basisQuat(x, up), [s, s, s], tone(i));
    }
  };
  const s = Math.sqrt((4 * Math.PI) / count) * r * 0.86;
  layer(count, r, s, () => (rand() < 0.08 ? 2 : 0));
  return dust(f, rand, 500, [8, 5, 5], { hole: 3.7, tones: [0, 1, 2], size: [0.02, 0.09], clear: [0, -1, 3.6] });
}

/** Picture wall: n x n blocks, each carrying its own piece of a case preview. */
export function wall(rand, { n, size = 6 } = {}) {
  const f = new Formation(KIND.WALL, [0, 0, size, 0]);
  const p = size / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    f.add([(x + 0.5 - n / 2) * p, (y + 0.5 - n / 2) * p, 0], ID, [p * 1.03, p * 1.03, p * lerp(0.9, 2.4, rand())], rand() < 0.03 ? 2 : 0);
  }
  return dust(f, rand, 360, [7.5, 5, 3.4], { hole: 4.4, tones: [0, 0, 1, 2], size: [0.03, 0.13], clear: [0, -1, 3.4] });
}

/** Seeds for the murmuration; the shader flies them along a wandering ribbon. */
export function flock(rand, { count } = {}) {
  const f = new Formation(KIND.FLOCK, [2.1, 0, 1, 0]);
  for (let i = 0; i < count; i++) {
    const s = lerp(0.6, 1.5, rand());
    f.add([(rand() * 2 - 1) * 30, Math.pow(rand(), 0.62), rand() * Math.PI * 2], ID, [0.3 * s, 0.026, 0.13 * s], rand() < 0.045 ? 1 : rand() < 0.16 ? 2 : 0);
  }
  return f;
}

const NUM = {
  1: ['..#..', '.##..', '#.#..', '..#..', '..#..', '..#..', '#####'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
};
/** Four landings of a staircase; `STEP(i)` is the top centre of landing i. */
export const STAIR = { w: 3.0, rise: 1.3, run: 3.35 };
export const stepTop = (i) => [(i - 1.5) * STAIR.run, -1.9 + i * STAIR.rise, -i * 0.9];
export function stairs(rand, { p = 0.25 } = {}) {
  const f = new Formation(KIND.STATIC);
  const n = Math.round(STAIR.w / p), base = -5.2;
  for (let i = 0; i < 4; i++) {
    const [cx, top, cz] = stepTop(i);
    const rows = Math.round((top - base) / p), num = NUM[i + 1];
    for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) for (let y = 0; y < rows; y++) {
      const isTop = y === rows - 1, side = x === 0 || x === n - 1 || z === n - 1 || z === 0;
      if (!isTop && !side) continue;
      if (z === 0 && !isTop) continue; // the back is never seen
      let tone = 0, out = 0;
      // the landing's number stands out on the front face
      const u = x - Math.round(n / 2 - 2.5), v = rows - 3 - y;
      if (z === n - 1 && v >= 0 && v < 7 && u >= 0 && u < 5 && num[v][u] === '#') { tone = 3; out = p * 0.55; }
      else tone = rand() < 0.02 ? 2 : 0;
      const fade = Math.min(1, (y + 1) / 7);
      if (rand() > fade * 1.15) continue; // the foot of each tower dissolves
      const s = p * 0.985;
      f.add([cx + (x + 0.5 - n / 2) * p, base + (y + 0.5) * p + (isTop ? Math.pow(rand(), 6) * 0.05 : 0), cz + (z + 0.5 - n / 2) * p + out / 2], ID, [s, s, s + out], tone);
    }
    // three small steps up to the next landing
    if (i < 3) {
      const [nx, nt, nz] = stepTop(i + 1);
      for (let k = 1; k <= 3; k++) for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) {
        const t = k / 4;
        f.add([lerp(cx + STAIR.w / 2, nx - STAIR.w / 2, 0.5) + (b - 1) * 0.12, lerp(top, nt, t) - 0.1, lerp(cz, nz, 0.5) + (a - 1.5) * 0.5], ID, [0.1, 0.1, 0.46], 1);
      }
    }
  }
  return dust(f, rand, 300, [9, 5, 4], { c: [0, 1, 0], hole: 5, tones: [0, 2, 1], clear: [-30, -1, -0.5] });
}

/** A literal block chain: interlocked links crossing the frame. */
export const LINK = 3.35;
export function chain(rand, { links = 7, pitch = 0.165 } = {}) {
  const f = new Formation(KIND.CHAIN, [1, 0, 0, 0]);
  const a = 1.12, R = 0.98, tube = 0.33;
  const straight = 2 * a, arc = Math.PI * R, len = 2 * straight + 2 * arc;
  const path = (s) => {
    s = ((s % len) + len) % len;
    if (s < straight) return [-a + s, R, 1, 0];
    s -= straight;
    if (s < arc) { const t = s / R; return [a + Math.sin(t) * R, Math.cos(t) * R, Math.cos(t), -Math.sin(t)]; }
    s -= arc;
    if (s < straight) return [a - s, -R, -1, 0];
    s -= straight;
    const t = s / R; return [-a - Math.sin(t) * R, -Math.cos(t) * R, -Math.cos(t), Math.sin(t)];
  };
  const n = Math.round(len / pitch), around = Math.round((2 * Math.PI * tube) / (pitch * 0.98));
  for (let l = 0; l < links; l++) {
    const cx = (l - (links - 1) / 2) * LINK, flat = l % 2 === 0;
    for (let i = 0; i < n; i++) {
      const [x, y, tx, ty] = path((i / n) * len);
      for (let k = 0; k < around; k++) {
        const w = ((k + (i % 2) * 0.5) / around) * Math.PI * 2;
        const c = Math.cos(w), s = Math.sin(w), m = Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(s), 4), -0.25);
        const h = pitch * (0.7 + 0.9 * Math.pow(rand(), 3)), r = tube * m + h * 0.2;
        const N = [-ty * c, tx * c, s]; // in-plane normal and the plane's own normal
        const q = [cx + x + N[0] * r, y + N[1] * r, N[2] * r], v = [N[0], N[1], N[2]], T = [tx, ty, 0];
        const turn = (p) => (flat ? p : [p[0], -p[2], p[1]]);
        const tone = l === (links - 1) / 2 ? 1 : rand() < 0.03 ? 2 : 0;
        f.add(turn(q), basisQuat(turn(T), turn(v)), [pitch * 0.94, h, pitch * 0.96], tone, l);
      }
    }
  }
  return dust(f, rand, 500, [12, 6, 5], { hole: 3, tones: [0, 1, 2], size: [0.02, 0.1] });
}

export function question(rand, { height = 5.4 } = {}) {
  const f = digits(rand, '?', { height, depth: 7, clear: [22, 1, 2.8] });
  for (const v of f.items) if (v[11] >= 0) v[3] = v[3] === 0 ? 1 : v[3] === 1 ? 0 : 2; // drawn with the accent colour
  return f;
}
