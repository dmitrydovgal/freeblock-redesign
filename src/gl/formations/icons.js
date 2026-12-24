import { Formation } from '../blocks.js';
import { KIND } from '../shaders.js';
import { ID } from '../util.js';

/*
 * Twelve services as block sculptures, in the spirit of the isometric icons on
 * the current site. Front faces +Z. Tones: 0 white, 1 blue, 2 pale, 3 ink.
 */
class Vox {
  constructor() { this.m = new Map(); }
  k(x, y, z) { return x + 64 + (y + 64) * 256 + (z + 64) * 65536; }
  set(x, y, z, t) { this.m.set(this.k(x, y, z), [x, y, z, t]); return this; }
  del(x, y, z) { this.m.delete(this.k(x, y, z)); return this; }
  has(x, y, z) { return this.m.has(this.k(x, y, z)); }
  /** Fills where fn(x,y,z) returns a tone; -1 carves, undefined leaves alone. */
  fill([x0, y0, z0], [x1, y1, z1], fn) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const t = typeof fn === 'number' ? fn : fn(x, y, z);
      if (t === undefined || t === false || t === null) continue;
      if (t < 0) this.del(x, y, z); else this.set(x, y, z, t);
    }
    return this;
  }
  box(a, b, t) { return this.fill(a, b, t); }
  /** Box with its vertical-plane (XY) corners rounded. */
  round([x0, y0, z0], [x1, y1, z1], r, t) {
    return this.fill([x0, y0, z0], [x1, y1, z1], (x, y, z) => {
      const dx = Math.max(x0 + r - x, x - (x1 - r), 0), dy = Math.max(y0 + r - y, y - (y1 - r), 0);
      return Math.hypot(dx, dy) <= r + 0.2 ? (typeof t === 'function' ? t(x, y, z) : t) : undefined;
    });
  }
  /** Disc facing +Z. */
  disc(cx, cy, z0, z1, r, t, inner = 0) {
    const R = Math.ceil(r);
    return this.fill([Math.floor(cx - R), Math.floor(cy - R), z0], [Math.ceil(cx + R), Math.ceil(cy + R), z1], (x, y, z) => {
      const d = Math.hypot(x - cx, y - cy);
      return d <= r + 0.15 && d >= inner - 0.15 ? (typeof t === 'function' ? t(x, y, z, d) : t) : undefined;
    });
  }
  art(rows, x0, yTop, z0, z1, map) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => { if (ch in map) for (let z = z0; z <= z1; z++) this.set(x0 + i, yTop - j, z, map[ch]); }));
    return this;
  }
}

const D = {
  // 01 Telegram Mini Apps: a phone and a paper plane
  phone(v) {
    v.round([-7, 0, -2], [7, 27, 1], 2, 0);
    v.round([-6, 1, 1], [6, 26, 1], 1, 1);
    v.box([-2, 25, 2], [2, 25, 2], 3);
    v.round([-5, 15, 2], [5, 23, 2], 1, 0);
    v.fill([-4, 16, 3], [4, 20, 3], (x, y) => (y - 16 <= 4 - Math.abs(x + 1.5) * 1.1 || y - 16 <= 2.6 - Math.abs(x - 2) ? 1 : undefined));
    v.disc(3, 21, 3, 3, 1, 1);
    for (const x of [-5, -1, 3]) { v.box([x, 9, 2], [x + 2, 12, 2], 0); v.box([x, 7, 2], [x + 2, 7, 2], 2); }
    v.round([-5, 3, 2], [5, 5, 2], 1, 0);
    // plane
    v.fill([2, -1, 4], [16, 12, 9], (x, y, z) => {
      const u = x - 2, w = y + 1; // wing: a triangle pointing up-right
      const top = Math.abs(w - u * 0.86) , d = u + w;
      if (z === 7 && w <= u * 0.98 + 0.4 && w >= u * 0.42 - 0.6 && d > 3) return 1;
      if (z === 6 && w <= u * 0.6 + 0.2 && w >= u * 0.18 - 0.5 && u > 3) return 2;
      return top < -1 ? 1 : undefined;
    });
  },
  // 02 wallet with coins
  wallet(v) {
    v.round([-12, 0, -5], [12, 17, -4], 2, 1);
    v.round([-12, 0, -3], [12, 15, 3], 2, (x, y, z) => (y === 15 && z < 2 ? 1 : 0));
    v.box([-10, 13, -2], [10, 16, 2], -1);
    v.disc(-4, 16, -2, -1, 6, (x, y, z, d) => (d > 4.6 ? 0 : 2));
    v.disc(4, 18, 0, 1, 6, (x, y, z, d) => (d > 4.6 ? 0 : d < 2.2 ? 1 : 2));
    v.round([4, 5, 4], [14, 11, 5], 2, 1);
    v.box([13, 5, 0], [14, 11, 4], 1);
    v.disc(8, 8, 6, 6, 1.5, 3);
    v.fill([-10, 2, 4], [2, 2, 4], (x) => (x % 2 ? 2 : undefined));
    v.fill([-10, 12, 4], [2, 12, 4], (x) => (x % 2 ? 2 : undefined));
  },
  // 03 smart contract standing in its tray
  contract(v) {
    v.box([-10, -3, -4], [10, 2, 6], (x, y, z) => (Math.abs(x) > 8 || z > 4 || z < -2 || y < -1 ? 1 : undefined));
    v.fill([-7, 0, 0], [7, 23, 2], (x, y) => (x + y > 25 ? undefined : 0));
    v.fill([2, 18, 1], [7, 23, 3], (x, y) => (x + y <= 25 && x + y >= 20 && x >= 2 && y >= 18 && x + y > 24 - (y - 18) * 0 && x > 1 ? 2 : undefined));
    for (const [y, a, b] of [[19, -5, 0], [16, -5, 5], [13, -5, 3], [10, -5, 5], [7, -5, 0]]) v.box([a, y, 3], [b, y, 3], 1);
    v.disc(5, 6, 3, 4, 3.4, (x, y, z, d) => (z === 4 && d < 2.4 ? undefined : 1));
    v.art(['...#', '#.#.', '.#..'], 3, 7, 4, 5, { '#': 0 });
    v.box([11, -3, 5], [15, 1, 9], (x, y, z) => ((x === 11 || x === 15) && (y === -3 || y === 1) ? 1 : 0));
    v.box([12, -2, 10], [14, 0, 10], 1);
  },
  // 04 audit: shield and magnifier
  audit(v) {
    const inside = (x, y, k = 0) => {
      const t = (24 - y) / 24, w = (t < 0.45 ? 10.5 : 10.5 * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.45) / 0.56, 2)))) - k;
      return Math.abs(x) <= w && y <= 24 - k - Math.abs(x) * 0.12 && y >= k;
    };
    v.fill([-11, 0, -2], [11, 24, 2], (x, y, z) => (inside(x, y) ? (z === 2 && inside(x, y, 2.4) ? undefined : 0) : undefined));
    v.fill([-11, 0, 1], [11, 24, 1], (x, y) => (inside(x, y, 2.4) ? 2 : undefined));
    v.fill([-7, 6, 2], [7, 19, 3], (x, y) => {
      const a = Math.abs(y - 9 + (x + 2)) < 2.1 && x <= -1 && x >= -6, b = Math.abs(y - 9 - (x + 2) * 1.05) < 2.2 && x >= -2 && x <= 6;
      return a || b ? 1 : undefined;
    });
    v.disc(10, 4, 5, 6, 5.4, (x, y, z, d) => (d > 3.6 ? 1 : z === 5 ? 0 : undefined));
    v.fill([12, -6, 5], [19, 2, 6], (x, y) => (Math.abs(x - 14 + (y + 0.5)) < 1.5 && x >= 14 ? 3 : undefined));
    v.box([-10, -3, -4], [8, -2, 4], (x, y) => (y === -3 ? 1 : 0));
  },
  // 05 payment terminal with a card
  terminal(v) {
    v.fill([-8, 0, -8], [8, 13, 9], (x, y, z) => (y <= 11 - (z + 8) * 0.5 ? (y === 0 ? 1 : 0) : undefined));
    const at = (z) => Math.floor(11 - (z + 8) * 0.5);
    v.fill([-6, 0, -7], [6, 14, -1], (x, y, z) => (y === at(z) ? 3 : y === at(z) + 1 && (Math.abs(x) === 6 || z === -7 || z === -1) ? 0 : undefined));
    v.fill([-4, 0, -6], [4, 14, -2], (x, y, z) => {
      // two bars on the display
      return y === at(z) + 1 && ((z === -5 && x < 3) || (z === -3 && x < 0)) ? 1 : undefined;
    });
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const z = 1 + r * 3, x = -6 + c * 4;
      v.fill([x, 0, z], [x + 2, 14, z + 1], (X, y, Z) => (y === at(Z) + 1 ? (r === 2 && c === 2 ? 1 : 2) : undefined));
    }
    v.round([-6, 11, -10], [6, 21, -9], 1, 1);
    v.box([-6, 17, -8], [6, 18, -8], 3);
    v.box([-4, 13, -8], [-1, 14, -8], 0);
    v.disc(12, 5, -1, 1, 5, (x, y, z, d) => (d > 3.6 ? 1 : 0));
  },
  // 06 gamepad
  gamepad(v) {
    const body = (x, y) => {
      const a = Math.abs(x);
      return (a <= 9 && y >= 5 && y <= 15) || Math.hypot(a - 9, y - 10) <= 5.8 || (a > 7 && Math.hypot((a - 11.6) * 1.12, (y - 4) * 0.66) <= 4.8);
    };
    v.fill([-18, -4, -3], [18, 17, 3], (x, y, z) => (body(x, y) && (Math.abs(z) < 3 || body(x * 1.1, (y - 8) * 1.12 + 8)) ? (Math.abs(z) < 1 ? 2 : 0) : undefined));
    v.box([-11, 9, 4], [-6, 10, 5], 1); v.box([-9, 7, 4], [-8, 12, 5], 1);
    for (const [x, y] of [[8, 12], [8, 7], [5, 9], [11, 9]]) v.box([x, y, 4], [x + 1, y + 1, 5], 1);
    for (const x of [-4, 3]) v.box([x - 1, 4, 4], [x + 1, 6, 6], 3);
    v.box([-1, 12, 4], [1, 12, 4], 3);
    v.box([-12, 15, -2], [-6, 17, 1], 1); v.box([6, 15, -2], [12, 17, 1], 1);
  },
  // 07 exchange: monitor with candles
  exchange(v) {
    v.round([-14, 6, -1], [14, 25, 1], 1, 0);
    v.box([-13, 7, 1], [13, 24, 1], 3);
    const c = [[-11, 9, 13, 8, 15, 1], [-8, 11, 14, 10, 17, 0], [-5, 10, 16, 9, 18, 0], [-2, 13, 17, 11, 19, 1], [1, 14, 20, 12, 21, 0], [4, 12, 16, 11, 19, 1], [7, 15, 20, 13, 22, 0], [10, 17, 22, 15, 23, 0]];
    for (const [x, a, b, l, h, t] of c) { v.box([x, l, 2], [x, h, 2], 2); v.box([x - 1, a, 2], [x, b, 3], t); }
    v.box([-3, 1, -2], [3, 6, 0], 0);
    v.round([-9, 0, -5], [9, 1, 5], 1, 1);
    v.box([-10, -1, -5], [10, -1, 8], 0);
    v.fill([-8, 0, 3], [4, 0, 7], (x, y, z) => ((x % 2) && (z % 2) ? 1 : 0));
    v.disc(8, 1, 4, 6, 1, 3);
  },
  // 08 NFT: three framed works
  nft(v) {
    v.box([-12, -3, -9], [12, 1, 8], (x, y, z) => (Math.abs(x) > 10 || Math.abs(z + 0.5) > 7 || y < -1 ? 1 : undefined));
    [[-4, -6, 6], [0, 0, 3], [4, 6, 0]].forEach(([x0, z, y0], i) => {
      const a = x0 - 7, b = x0 + 7, lo = y0, hi = y0 + 15;
      v.box([a, 0, z], [b, hi, z + 1], (x, y) => (x < a + 2 || x > b - 2 || y > hi - 2 || y < lo + 2 ? 0 : 2));
      const cx = x0, cy = (lo + hi) / 2;
      if (i === 0) v.disc(cx, cy, z + 1, z + 2, 3.6, 1);
      if (i === 1) v.disc(cx, cy, z + 1, z + 3, 3.8, (x, y, zz, d) => (zz === z + 3 && d > 2.6 ? undefined : x + y > cx + cy + 2 ? 2 : 1));
      if (i === 2) v.fill([a, lo, z + 1], [b, hi, z + 3], (x, y, zz) => { const d = Math.abs(x - cx) * 1.15 + Math.abs(y - cy); return d <= 5.2 - (zz - z - 1) * 1.4 ? (x < cx ? 1 : zz === z + 3 ? 0 : 3) : undefined; });
    });
  },
  // 09 trading bot
  bot(v) {
    v.round([-10, 9, -6], [10, 24, 5], 3, 0);
    v.round([-8, 11, 5], [8, 21, 6], 2, 3);
    for (const x of [-4, 4]) v.disc(x, 17, 7, 7, 2, 1);
    v.box([-3, 13, 7], [3, 13, 7], 0);
    for (const s of [-1, 1]) { v.box([s * 11, 14, -3], [s * 12, 19, 2], 1); v.box([s * 13, 15, -2], [s * 13, 18, 1], 2); }
    v.box([0, 25, 0], [0, 28, 0], 2); v.disc(0, 30, -1, 1, 1.6, 1);
    v.box([-3, 7, -3], [3, 8, 2], 2);
    v.round([-9, -2, -5], [9, 6, 4], 2, 0);
    [2, 4, 3, 6, 5].forEach((h, i) => v.box([-6 + i * 3, -1, 5], [-5 + i * 3, -1 + h, 5], i % 2 ? 1 : 3));
    v.round([-11, -4, -7], [11, -3, 6], 1, 1);
  },
  // 10 blockchain: linked cubes
  chain(v) {
    const cube = (cx, cy, cz, t, r = 4) => v.box([cx - r, cy - r, cz - r], [cx + r, cy + r, cz + r], (x, y, z) => {
      const e = (Math.abs(x - cx) === r) + (Math.abs(y - cy) === r) + (Math.abs(z - cz) === r);
      return e >= 2 ? t : t === 1 ? 1 : 0;
    });
    cube(-7, 5, 5, 0); cube(7, 5, 5, 0); cube(-7, 5, -7, 0); cube(7, 5, -7, 2);
    cube(0, 17, -1, 1);
    v.box([-3, 4, 4], [3, 6, 6], 1); v.box([-8, 4, -3], [-6, 6, 1], 1); v.box([6, 4, -3], [8, 6, 1], 1);
    for (const [x, z] of [[-4, 2], [4, 2], [-4, -4], [4, -4]]) v.box([x - 1, 9, z - 1], [x + 1, 13, z + 1], 3);
    v.box([-13, -1, -13], [13, 0, 11], (x, y) => (y ? 1 : 0));
  },
  // 11 swap: two coins and turning arrows
  swap(v) {
    v.disc(-5, 13, -1, 2, 7.5, (x, y, z, d) => (d > 5.8 ? 0 : z === 2 ? (d < 3 ? 1 : undefined) : 2));
    v.disc(7, 11, 4, 7, 7.5, (x, y, z, d) => (d > 5.8 ? 1 : z === 7 ? (d < 3 ? 0 : undefined) : 1));
    v.fill([-18, -4, 1], [19, 29, 3], (x, y) => {
      const dx = x - 1, dy = y - 12, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      if (d < 13.2 || d > 16) return undefined;
      return (a > 0.5 && a < 2.35) || (a < -0.8 && a > -2.65) ? 1 : undefined;
    });
    v.fill([8, 14, 1], [20, 25, 3], (x, y) => (Math.abs(x - 14) <= (y - 14) * 0.72 && y < 21 ? 1 : undefined));
    v.fill([-18, -2, 1], [-6, 12, 3], (x, y) => (Math.abs(x + 12) <= (9 - y) * 0.72 && y > 2 && y <= 9 ? 1 : undefined));
    v.box([-13, -6, -5], [15, -5, 10], (x, y, z) => (y === -5 && (Math.abs(x - 1) > 12 || z < -3 || z > 8) ? 2 : y === -6 ? 0 : undefined));
  },
  // 12 tokenised real estate
  building(v) {
    for (let f = 0; f < 5; f++) {
      const y = f * 5, s = f % 2;
      v.box([-8 + s, y, -7], [8 + s, y, 7], 0);
      v.box([-7 + s, y + 1, -6], [7 + s, y + 4, 6], (x, yy, z) => {
        const ax = Math.abs(x - s), az = Math.abs(z);
        const col = (ax === 7 && az === 6) || (az === 6 && (x - s) % 5 === 0) || (ax === 7 && z % 4 === 0);
        return col ? 0 : (x * 7 + z * 5 + f * 3) % 9 === 0 ? 3 : 1;
      });
    }
    v.box([-7, 25, -7], [9, 25, 7], 0); v.box([-3, 26, -4], [4, 28, 2], 0);
    v.disc(0, 31, -2, 0, 4, (x, y, z, d) => (d > 2.8 ? 1 : 0));
    v.box([-13, -2, -10], [13, -1, 11], (x, y) => (y === -1 ? 2 : 1));
    for (const [x, z] of [[-11, 8], [11, 8], [11, -4], [-11, 0]]) { v.box([x, 0, z], [x, 1, z], 3); v.box([x - 1, 2, z - 1], [x + 1, 4, z + 1], 2); }
    v.box([-2, 0, 7], [2, 3, 7], 3);
  },
};

export const ICONS = ['phone', 'wallet', 'contract', 'audit', 'terminal', 'gamepad', 'exchange', 'nft', 'bot', 'chain', 'swap', 'building'];

/** Radius of the tiled ground shared by all twelve sculptures. */
const GROUND = 5.4;
export function groundTiles(rand, pitch) {
  const out = [], n = Math.ceil(GROUND / pitch);
  for (let x = -n; x <= n; x++) for (let z = -n; z <= n; z++) {
    const r = Math.hypot(x, z) * pitch;
    if (r > GROUND) continue;
    const k = 1 - Math.pow(r / GROUND, 2.2);
    const s = pitch * 0.92 * Math.min(1, k * 1.7) * (0.75 + 0.25 * rand());
    if (s < 0.03) continue;
    out.push([[x * pitch, 0, z * pitch], [s, 0.05 + 0.1 * Math.pow(rand(), 4) * k, s], rand() < 0.025 * k ? 1 : rand() < 0.14 ? 2 : 0]);
  }
  return out;
}

/** @param {string} name @param {ReturnType<typeof groundTiles>} ground same array for every icon, so tiles keep their identity */
export function icon(name, ground, { max, size = 4.5 } = {}) {
  const v = new Vox();
  D[name](v);
  const all = [...v.m.values()];
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const a of all) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a[i]); hi[i] = Math.max(hi[i], a[i]); }
  const span = Math.max((hi[0] - lo[0]) * 0.92, hi[1] - lo[1]) + 1, p = size / span;
  let vis = all.filter(([x, y, z]) => !(v.has(x + 1, y, z) && v.has(x - 1, y, z) && v.has(x, y + 1, z) && v.has(x, y - 1, z) && v.has(x, y, z + 1) && v.has(x, y, z - 1)));
  // the far side is never on screen: drop it first when blocks are scarce
  if (vis.length > max) vis = vis.filter(([x, y, z]) => !(v.has(x + 1, y, z) && v.has(x, y + 1, z) && v.has(x, y, z + 1) && v.has(x - 1, y, z)));
  const f = new Formation(KIND.ICON);
  const base = -2.2;
  for (const [q, s, t] of ground) f.add([q[0], base - 0.04, q[2]], ID, s, t);
  f.fixed = ground.length;
  const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
  for (const [x, y, z, t] of vis) f.add([(x - cx) * p, base + 0.28 + (y - lo[1] + 0.5) * p, (z - cz) * p], ID, [p * 0.985, p * 0.985, p * 0.985], t);
  return f;
}
