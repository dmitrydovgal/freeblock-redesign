import * as THREE from 'three';
import { clamp01, lerp } from './util.js';
import { stepTop, LINK } from './formations/shapes.js';

/*
 * The whole page is one film. `u` is the position in it: every integer is a
 * composed frame ("key"), everything in between is a camera move. The same `u`
 * always gives the same picture, so the film plays both ways with the scroll.
 *
 *   0-3    hero            4-7    numbers        8-19   services
 *   20     AI              21-26  cases          27-29  reviews
 *   30-34  process         35-36  stack          37     questions
 *   38-39  contact
 */
const RAD = Math.PI / 180;
const { sin, cos, tan, PI, abs, pow, max, min, floor } = Math;
const seg = (a, b, t) => clamp01((t - a) / (b - a));
const soft = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const io = (t) => { t = clamp01(t); return t * t * t * (t * (6 * t - 15) + 10); };
const bell = (t) => sin(PI * clamp01(t));

/* ------------------------------------------------------------------ sets */
// All sets stand in one continuous space. `b` turns a set about the vertical;
// it keeps growing, so the camera never has to unwind between sets.
const MAIN = [0, 0, -78];
const SETS = {
  hero: { at: [0, 0, 0], b: 0 },
  num: { at: MAIN, b: 0 },
  ai: { at: MAIN, b: 1260 },
  steps: { at: [0, -34, -78], b: 1620 },
  stack: { at: [0, -84, -78], b: 1800 },
  ask: { at: [30, -84, -78], b: 1800 },
};
for (let i = 0; i < 12; i++) SETS['s' + i] = { at: MAIN, b: i * 90 };

const BIG = 3.4; // the last bird is this much larger: the page ends far away from everything

/* ------------------------------------------------------------------ keys */
// c  what the camera looks at, in the set's own axes
// az, el  direction to the camera in degrees · d distance · f lens · r roll
// s  where the subject sits on screen (-1..1) · w width that has to stay visible
// e  half-size of the area with shadows · k scale of the blocks
// cl blocks vanish below this height of the screen (0..1), where the text stands
// p  the same for portrait screens, where the subject is put into the free band
//    between the texts: h its height in world units, at its place in the band,
//    v the least world height to show, m blocks melt away above the text over this much of the screen
const KEYS = [];
const key = (u, set, w, o) => { KEYS[u] = { set, world: w, r: 0, f: 32, s: [0, 0], w: 8, e: 7, k: 1, cl: 0, ...o }; };

key(0, 'hero', 'blue', { c: [0.2, 0.55, 0], az: 24, el: 7, d: 14.6, s: [0.1, 0.3], w: 10.8, p: { s: [0, 0.34], az: 34, w: 8.6, h: 5.6 } });
key(1, 'hero', 'blue', { c: [0.5, 0.2, 0], az: -90, el: 88, d: 23.4, s: [0, -0.03], w: 13.4, e: 9, p: { s: [0, 0.06], w: 14.4, v: 25 } });
key(2, 'hero', 'blue', { c: [0.35, 0.25, 0.35], az: 42, el: 28, d: 18.6, s: [0.42, -0.03], w: 8.6, p: { s: [0, 0.34], w: 8.4, h: 7.6 } });
key(3, 'hero', 'blue', { c: [0, 0.8, 0], az: 0, el: -13, d: 12.2, f: 46, s: [0, 0.24], w: 12, p: { s: [0, 0.3], w: 9, h: 6.4, at: 0.55 } });

key(4, 'num', 'white', { c: [0, 0, 0], az: -26, el: 5, d: 16.4, s: [0.33, 0.04], w: 11.9, cl: 0.12, p: { s: [0, 0.2], h: 6.6 } });
key(5, 'num', 'white', { c: [0, 0, 0], az: 13, el: -13, d: 14.6, s: [0.32, 0.04], w: 12.2, cl: 0.12, p: { s: [0, 0.2], h: 6.4 } });
key(6, 'num', 'white', { c: [0, 0, 0], az: 14, el: 15, d: 17.6, s: [0.27, 0.04], w: 15.6, cl: 0.12, p: { s: [0, 0.2], w: 14.4, h: 6.2 } });
key(7, 'num', 'white', { c: [0, 0, 0], az: -32, el: 3, d: 15.4, s: [0.34, 0.03], w: 5.4, cl: 0.12, p: { s: [0, 0.22], w: 7, h: 8.3, at: 0.52 } });

const WIDE = { 1: 8, 5: 7.8, 6: 8.6, 10: 7.8 }; // sculptures that need more room
for (let i = 0; i < 12; i++) key(8 + i, 's' + i, 'ice', { c: [0, 0.05, 0], az: 32, el: 27, d: 4.93 * (WIDE[i] || 7.2), f: 12.5, s: [i in WIDE ? 0.05 : 0.09, -0.04], w: WIDE[i] || 7.2, p: { s: [0, 0.13], w: (WIDE[i] || 7.2) + 1.2, h: i in WIDE ? 6.6 : 6.1, m: 0.07 } });

key(20, 'ai', 'ink', { c: [0, 0, 0], az: 0, el: 6, d: 16.4, f: 30, s: [0.45, 0], w: 7, p: { s: [0, 0.34], h: 6.8, m: 0.05 } });

[[-26, 5], [22, 9], [-18, -6], [27, 3], [-24, 12], [17, 4]].forEach(([az, el], i) =>
  key(21 + i, 'ai', 'ink', { c: [0, 0, 0], az, el, d: 14.6, s: [0.36, 0], w: 6.6, p: { s: [0, 0.31], w: 7.4, h: 6.9, m: 0.03 } }));

key(27, 'ai', 'blue', { c: [0, 1.4, 0], az: 138, el: -9, d: 17, f: 42, s: [0.12, 0.42], w: 4, e: 11, cl: 0.53, p: { s: [0, 0.46], h: 7, m: 0.12 } });
key(28, 'ai', 'blue', { c: [2, 0.4, 0], az: 174, el: 19, d: 18, f: 38, s: [0.1, 0.42], w: 4, e: 11, cl: 0.53, p: { s: [0, 0.5], h: 7, m: 0.12 } });
key(29, 'ai', 'blue', { c: [-1, 0.6, 0], az: 214, el: 4, d: 15, f: 44, s: [0.16, 0.42], w: 4, e: 11, cl: 0.53, p: { s: [0, 0.64], h: 7, m: 0.12 } });

for (let i = 0; i < 4; i++) {
  const [x, y, z] = stepTop(i);
  key(30 + i, 'steps', 'white', { c: [x + 0.5, y - 0.35, z], az: -32 + i * 5, el: 20 - i * 1.5, d: 15.4, s: [0.42, -0.1 + i * 0.045], w: 5.6, e: 8, p: { s: [0, -0.42], w: 6.2, h: i ? 7.4 : 8.8, at: i ? 0.4 : 0.47 } });
}
key(34, 'steps', 'white', { c: [0.2, -0.5, -1.3], az: -38, el: 25, d: 23, s: [0.3, -0.06], w: 13.4, e: 10, p: { s: [0, -0.3], w: 12.4, h: 11.4 } });

key(35, 'stack', 'ink', { c: [-LINK * 1.5, 0, 0], az: 30, el: 14, d: 15.5, r: -13, s: [0.14, 0.34], w: 4, e: 9, cl: 0.43, p: { s: [0, 0.42], d: 19, h: 5.4 } });
key(36, 'stack', 'ink', { c: [LINK, 0, 0], az: -24, el: -10, d: 14.5, r: 5, s: [0.1, 0.35], w: 4, e: 9, cl: 0.43, p: { s: [0, 0.42], d: 19, h: 5.4 } });

key(37, 'ask', 'ice', { c: [0, 0, 0], az: 22, el: 6, d: 17.4, s: [-0.58, -0.05], w: 4, p: { s: [0.3, 0.46], d: 30 } });

key(38, 'ask', 'blue', { c: [0.4 * BIG, 0.7 * BIG, 0], az: 28, el: -7, d: 15.2 * BIG, s: [0.16, 0.36], w: 11 * BIG, e: 7 * BIG, k: BIG, p: { s: [0, 0.3], w: 8.4 * BIG, h: 6 * BIG } });
key(39, 'ask', 'blue', { c: [0.4 * BIG, 0.9 * BIG, 0], az: -14, el: 10, d: 21 * BIG, s: [-0.5, 0.38], w: 10 * BIG, e: 7 * BIG, k: BIG, p: { s: [0.5, 1.6], w: 7 * BIG } });

export const LAST = KEYS.length - 1;

/**
 * Turns the keys into plain numbers for the current screen.
 * @param {Object<number,[number,number]>} [bands] portrait: the free part of the screen at each key, 0..1 from the top
 */
function resolve(aspect, bands) {
  return KEYS.map((key, u) => {
    const tall = aspect < 1, k = tall && key.p ? { ...key, ...key.p } : key;
    const { at, b } = SETS[k.set], [cx, cy, cz] = k.c, a = b * RAD;
    const sx = k.s[0];
    let sy = k.s[1], view = max(k.w / (aspect * (1 - abs(sx))), k.v || 0), cl = tall ? 0 : k.cl, cs = min(0.12, cl * 0.24);
    const band = tall && k.h && bands?.[u];
    if (band) {
      const [y0, y1] = band, room = max(0.12, y1 - y0);
      sy = 1 - 2 * (y0 + room * (k.at ?? 0.5));
      view = max(view, k.h / room);
      if (k.m) { cs = k.m; cl = 1 - y1 + cs * 0.95; }
    }
    return {
      x: at[0] + cx * cos(a) + cz * sin(a), y: at[1] + cy, z: at[2] - cx * sin(a) + cz * cos(a),
      az: b + k.az, el: k.el, d: max(k.d, view / (2 * tan((k.f * RAD) / 2))), r: k.r, f: k.f, sx, sy, e: k.e, b, k: k.k, cl, cs,
    };
  });
}

/* ---------------------------------------------------------- camera moves */
const mix = (o, A, B, t) => { for (const k in A) o[k] = lerp(A[k], B[k], t); return o; };
/** Distance that keeps a subject of the given on-screen size when the lens changes. */
const span = (S) => 2 * S.d * tan((S.f * RAD) / 2);
const dolly = (size, f) => size / (2 * tan((f * RAD) / 2));

const glide = (t, A, B, o) => mix(o, A, B, io(seg(0.1, 0.9, t)));

const MOVES = {
  // --- inside the hero ---
  0(t, A, B, o) { // over the wing and up until we look straight down
    mix(o, A, B, io(t));
    o.el = lerp(A.el, B.el, io(seg(0, 0.86, t)));
    o.d += 3 * bell(t);
  },
  1(t, A, B, o) { // sucked in with the parts, then thrown back
    mix(o, A, B, io(t));
    o.el = lerp(A.el, B.el, io(seg(0.18, 1, t)));
    o.d -= 9 * bell(seg(0, 0.7, t));
    o.r = 18 * bell(t);
  },
  2(t, A, B, o) { // under the cube and out in front of the bird
    mix(o, A, B, io(t));
    o.el -= 38 * bell(io(t));
    o.d -= 2.5 * bell(t);
    o.r = -10 * bell(t);
  },

  // --- hero > numbers: straight through the bird and down a corridor of blocks ---
  3(t, A, B, o) {
    const go = io(seg(0.05, 1, t)) - 0.028 * bell(seg(0, 0.16, t));
    const settle = io(seg(0.7, 1, t)), leave = soft(seg(0, 0.24, t));
    mix(o, A, B, settle);
    o.z = lerp(A.z, B.z, go);
    o.y = lerp(A.y, B.y, leave);
    o.az = lerp(A.az, B.az, settle);
    o.el = lerp(A.el * (1 - leave), B.el, settle);
    o.d = lerp(A.d, B.d, go);
    o.sx = lerp(A.sx * (1 - leave), B.sx, settle);
    o.sy = lerp(A.sy * (1 - leave), B.sy, settle);
    o.f = lerp(A.f, B.f, t) + 52 * bell(seg(0.08, 0.92, t));
    o.r = 34 * bell(seg(0.2, 0.96, t));
    o.e = 9;
    o.rush = 0.95 * bell(seg(0.14, 0.88, t));
  },

  // --- between the numbers: three different swings ---
  4(t, A, B, o) { glide(t, A, B, o); o.d -= 2.4 * bell(t); },
  5(t, A, B, o) { glide(t, A, B, o); o.el += 16 * bell(t); o.r = 7 * bell(t); },
  6(t, A, B, o) { glide(t, A, B, o); o.d += 4 * bell(t); o.el -= 10 * bell(t); },

  // --- numbers > services: over the top on a crane while the lens closes to isometry ---
  7(t, A, B, o) {
    const e = io(t);
    mix(o, A, B, e);
    o.el = lerp(lerp(A.el, 82, soft(seg(0, 0.56, t))), B.el, soft(seg(0.48, 1, t)));
    o.f = lerp(lerp(A.f, 66, soft(seg(0, 0.38, t))), B.f, io(seg(0.3, 1, t)));
    o.d = dolly(lerp(span(A), span(B), e) * (1 + 0.35 * bell(t)), o.f);
  },

  // --- services > AI: a spiral dive while the lights go out ---
  19(t, A, B, o) {
    const e = io(t);
    mix(o, A, B, e);
    o.el = lerp(lerp(A.el, 58, soft(seg(0, 0.45, t))), B.el, soft(seg(0.38, 1, t)));
    o.f = lerp(A.f, B.f, io(seg(0.1, 0.9, t)));
    o.d = dolly(lerp(span(A), span(B), e) * (1 - 0.3 * bell(t)), o.f);
    o.r = -16 * bell(t);
  },

  // --- AI > cases: the floor folds up into a wall, and the horizon goes with it ---
  20(t, A, B, o) {
    const e = io(t);
    mix(o, A, B, e);
    o.el = lerp(lerp(A.el, 64, soft(seg(0, 0.42, t))), B.el, io(seg(0.46, 0.98, t)));
    o.d = lerp(A.d, B.d, e) + 1.5 * bell(t);
    o.y += -1.6 * bell(seg(0, 0.9, t));
    o.sx = lerp(A.sx, B.sx, e) * (1 - 0.7 * bell(t));
  },

  // --- cases > reviews: turn the picture edge-on until it is a line, and open the line ---
  26(t, A, B, o) {
    const edge = B.az - (B.az % 90 + 90) % 90; // the nearest side view of the wall
    mix(o, A, B, io(seg(0.4, 1, t)));
    const turn = t < 0.47 ? lerp(A.az, edge, io(seg(0, 0.47, t))) : lerp(edge, B.az, io(seg(0.47, 1, t)));
    o.az = turn;
    o.el = lerp(A.el * (1 - soft(seg(0, 0.36, t))), B.el, io(seg(0.5, 1, t)));
    o.sx = lerp(A.sx * (1 - io(seg(0, 0.42, t))), B.sx, io(seg(0.55, 1, t)));
    o.sy = lerp(A.sy * (1 - io(seg(0, 0.42, t))), B.sy, io(seg(0.55, 1, t)));
    o.d = lerp(A.d, B.d, io(t)) - 5.5 * bell(seg(0.05, 0.85, t));
    o.r = 0;
  },

  // --- reviews > process: a barrel roll and a dive after the flock ---
  29(t, A, B, o) {
    const e = io(t);
    mix(o, A, B, e);
    o.r = -360 * io(seg(0.06, 0.88, t));
    o.el += 34 * bell(seg(0, 0.94, t));
    o.x += 5 * bell(t);
    o.sx *= 1 - bell(t); o.sy *= 1 - bell(t);
    o.d += 5 * bell(t);
    o.f += 18 * bell(t);
    o.rush = 0.34 * bell(seg(0.15, 0.85, t));
  },

  33(t, A, B, o) { glide(t, A, B, o); },

  // --- process > stack: off the last step, falling and looking straight down ---
  34(t, A, B, o) {
    const fall = pow(seg(0.17, 0.84, t), 1.5), e = io(t);
    mix(o, A, B, e);
    const over = io(seg(0, 0.24, t)), level = io(seg(0.74, 1, t));
    o.el = lerp(lerp(A.el, 89, over), B.el, level);
    o.y = lerp(A.y, B.y, fall < 1 ? 1 - pow(1 - fall, 1.25) : 1) + 1.4 * bell(seg(0, 0.2, t));
    const [lx, , lz] = stepTop(3), side = [SETS.steps.at[0] - (lx + 3), SETS.steps.at[2] - lz]; // the set is turned by 180 degrees
    o.x = lerp(lerp(A.x, side[0], over), B.x, io(seg(0.42, 0.95, t)));
    o.z = lerp(lerp(A.z, side[1], over), B.z, io(seg(0.42, 0.95, t)));
    o.d = lerp(A.d, B.d, e) - 7 * bell(seg(0.1, 0.95, t));
    o.f = lerp(A.f, B.f, e) + 30 * bell(seg(0.1, 0.9, t));
    o.sx = lerp(A.sx * (1 - over), B.sx, level);
    o.sy = lerp(A.sy * (1 - over), B.sy, level);
    o.r = lerp(0, B.r, level);
    o.rush = 0.6 * bell(seg(0.2, 0.86, t));
  },
  35(t, A, B, o) { glide(t, A, B, o); o.d += 2 * bell(t); },

  // --- stack > questions: a whip pan along the chain ---
  36(t, A, B, o) {
    const e = io(t);
    mix(o, A, B, e);
    const whip = io(seg(0.16, 0.86, t));
    o.x = lerp(A.x, B.x, whip);
    o.az = lerp(A.az, B.az, io(seg(0.4, 1, t)));
    o.r = lerp(A.r, 0, soft(seg(0, 0.4, t)));
    o.pan = 0.3 * pow(bell(seg(0.16, 0.86, t)), 2);
  },

  // --- questions > contact: pull back until the question is a dot inside something bigger ---
  37(t, A, B, o) {
    const e = io(seg(0, 1, t));
    mix(o, A, B, e);
    o.d = A.d * pow(B.d / A.d, e);
    o.x = lerp(A.x, B.x, e); o.y = lerp(A.y, B.y, io(seg(0.3, 1, t)));
    o.r = 8 * bell(t);
  },
  38(t, A, B, o) { mix(o, A, B, soft(t)); },
};
for (let i = 8; i < 19; i++) MOVES[i] = (t, A, B, o) => { glide(t, A, B, o); o.el += 9 * bell(io(seg(0.1, 0.9, t))); o.d -= 4 * bell(t); };

/* ------------------------------------------------- how one world replaces another */
// each returns [type, progress, centre x, centre y, angle]
const at = (o) => [0.5 + o.sx / 2, 0.5 + o.sy / 2];
const WIPES = {
  3: (t, o) => [1, pow(seg(0.26, 0.86, t), 1.9), ...at(o), 0],            // light at the end of the corridor
  7: (t) => [0, soft(seg(0.25, 0.75, t)), 0.5, 0.5, 0],
  19: (t, o) => [2, io(seg(0.16, 0.78, t)), 0.5, 0.5, -o.r * RAD],         // dark rises from below
  26: (t, o) => [4, seg(0.44, 0.76, t), ...at(o), 0],                      // the line opens
  29: (t, o) => [2, io(seg(0.24, 0.74, t)), 0.5, 0.5, o.r * RAD],          // the horizon rolls over
  34: (t) => [1, pow(seg(0.12, 0.66, t), 1.5), 0.5, 0.5, 0],               // the well we fall into
  36: (t) => [3, seg(0.2, 0.74, t), 0.5, 0.5, 0],                          // blocks swept by the pan
  37: (t, o) => [5, seg(0.04, 0.62, t), ...at(o), 0],                      // the old world shrinks to a dot
};

/* ----------------------------------------------------------------- shapes */
// Local place of every shape inside its set: t is time, u the film position.
const flap = (t, base, amp, rate = 2.1) => { const p = t * rate; return [base + amp * sin(p), -0.06 - 0.24 * amp * sin(p - 1), -0.42 * amp * sin(p - 0.3), 0.1 * amp * sin(p - 0.6)]; };
const SHAPES = {
  bird: { set: 'hero', form: 'bird', put(l, u, t) { const [a, k, y, r] = flap(t, 0.52, 0.3); l.p = [a, k, 1, 0]; l.y = y; l.rz = 0.09 + r; l.rx = 0.05 * sin(t * 0.5); } },
  birdX: { set: 'hero', form: 'birdX', put(l, u, t) { l.p = [0.03 + 0.03 * sin(t * 0.9), 0, 0, 0]; l.ry = 0.03 * sin(t * 0.4); l.y = 0.08 * sin(t * 0.7); } },
  cube: { set: 'hero', form: 'cube', put(l, u, t) { l.ry = 0.1 * sin(t * 0.36); l.y = 0.12 * sin(t * 0.6); l.rx = 0.04 * sin(t * 0.43); } },
  birdF: { set: 'hero', form: 'bird', put(l, u, t) { const [a, k, y] = flap(t, 0.46, 0.26, 1.7); l.p = [a, k - 0.05, 1, 0]; l.y = y; l.ry = -PI / 2; l.rz = 0.2 + 0.03 * sin(t * 0.8); } },
  tunnel: { set: 'hero', form: 'tunnel', put(l, u, t) { l.p = [1, 0, 0, 0]; l.y = 0; } },
  n88: { set: 'num', form: 'n88', put: sway },
  n51: { set: 'num', form: 'n51', put: sway },
  n137: { set: 'num', form: 'n137', put: sway },
  n8: { set: 'num', form: 'n8', put(l, u, t) { sway(l, u, t); l.rz = (PI / 2) * io(seg(7.02, 7.4, u)); } }, // eight becomes infinity on its way out
  orb: { set: 'ai', form: 'orb', put(l, u, t) { l.ry = t * 0.12; l.p = [0.62 + 0.6 * bell(seg(19.6, 20.3, u)), 0, 0, 0]; } },
  wall: { set: 'ai', form: 'wall', put(l, u, t) {
    const c = u - 21, i = Math.max(0, Math.min(4, floor(c)));
    l.p = [soft(seg(0.16, 0.84, c - i)), [0, 1, 2, 3, 4][i], 6, 1 - io(seg(20.5, 20.92, u))];
    l.ry = 0.03 * sin(t * 0.5) * seg(20.9, 21, u);
  } },
  flock: { set: 'ai', form: 'flock', put(l, u) { l.p = [2.1, u * 5, 1, 0.6]; l.y = 0.4; } },
  stairs: { set: 'steps', form: 'stairs', put(l) { l.y = 0; } },
  chain: { set: 'stack', form: 'chain', put(l, u, t) { l.p = [1, 0, 0, 0]; l.rx = u * 0.9; l.y = 0.1 * sin(t * 0.5); } },
  ask: { set: 'ask', form: 'ask', put(l, u, t) { l.ry = 0.16 * sin(t * 0.5); l.y = 0.1 * sin(t * 0.7); } },
  birdC: { set: 'ask', form: 'bird', put(l, u, t) { const [a, k, y, r] = flap(t, 0.48, 0.32); l.p = [a, k, 1, 0]; l.s = BIG; l.y = y * BIG; l.rz = 0.1 + r; } },
};
function sway(l, u, t) { l.ry = 0.07 * sin(t * 0.42); l.rx = 0.03 * sin(t * 0.55); l.y = 0.06 * sin(t * 0.7); l.p = [1, 0, 0, 0]; }
for (let i = 0; i < 12; i++) SHAPES['s' + i] = { set: 's' + i, form: 's' + i, put(l) { l.p = [0, 0, 0, 0]; } };

/* ---------------------------------------------------------------- flights */
// from, to, when, [stagger, randomness, swirl, noise], [tumble, shrink, arc, pull], wave direction, swirl axis
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const FLIGHTS = [
  ['bird', 'birdX', 0.12, 0.96, [1.1, 0.12, 0, 0.12], [0.25, 0, 0, -0.12], [-0.1, 0, 0], X],
  ['birdX', 'cube', 1.08, 1.9, [0.8, 0.45, 3.4, 0.5], [5, 0.3, 0, 0.55], [0, 0, 0.1], Y],
  ['cube', 'birdF', 2.12, 2.92, [0.65, 0.4, -2.6, 1.1], [6, 0.2, 0, -0.5], [0, 0.2, 0], Y],
  ['birdF', 'tunnel', 3.04, 3.42, [0.4, 0.6, 1.1, 1.3], [7, 0.05, 0, -0.5], [0, 0, -0.1], Z],
  ['tunnel', 'n88', 3.56, 3.99, [0.62, 0.55, 1.4, 1], [6, 0.25, 0, 0], [0, 0, 0.012], Z],
  ['n88', 'n51', 4.14, 4.86, [1.1, 0.16, 0, 0.5], [3.2, 0.15, 0.9, 0], [0.14, 0, 0], X],
  ['n51', 'n137', 5.14, 5.86, [1.1, 0.16, 0, 0.4], [3.2, 0.15, -1.6, 0], [0, -0.18, 0], X],
  ['n137', 'n8', 6.14, 6.86, [0.7, 0.35, 5.4, 0.2], [2, 0.3, 0, 0.35], [0.05, 0, 0], Z],
  ['n8', 's0', 7.2, 7.94, [1, 0.45, 0, 0.8], [5, 0.2, 3.4, 0], [0, 0.18, 0], Y],
  ...Array.from({ length: 11 }, (_, i) => ['s' + i, 's' + (i + 1), 8.14 + i, 8.86 + i, [0.9, 0.3, 0, 0.12], [2.6, 0.35, 1.5, 0.1], [0, i % 2 ? -0.16 : 0.16, 0], Y]),
  ['s11', 'orb', 19.06, 19.9, [0.9, 0.35, 5.2, 0.5], [6, 0.3, 0, 0.3], [0, 0.12, 0], Y],
  ['orb', 'wall', 20.08, 20.56, [0.7, 0.4, 0, 0.5], [4, 0.2, 1.8, -0.2], [0, 0.2, 0], Y],
  ['wall', 'flock', 26.42, 27, [0.8, 0.4, 0, 1.1], [3, 0.2, 0, 0], [0, 0.16, 0], Y],
  ['flock', 'stairs', 29.08, 29.96, [0.75, 0.4, 1.2, 1], [4, 0.2, 0, 0], [0.03, 0, 0], X],
  ['stairs', 'chain', 34.14, 34.96, [0.9, 0.5, 0, 1.4], [6, 0.2, 0, -0.15], [0, -0.16, 0], Y],
  ['chain', 'ask', 36.2, 36.94, [0.9, 0.3, 0, 0.7], [4, 0.2, 0, 0], [-0.06, 0, 0], X],
  ['ask', 'birdC', 37.1, 37.96, [0.8, 0.5, 2.2, 1.6], [6, 0.1, 0, -0.1], [0, 0.18, 0], Z],
];

/* ---------------------------------------------------------------- director */
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
const _v = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), BACK = new THREE.Vector3(0, 0, 1);

export class Journey {
  constructor(stage, blocks, forms) {
    this.stage = stage; this.blocks = blocks; this.forms = forms;
    this.images = [];
    this.o = {}; this.l = {};
    this.world = 'blue';
    this.u = -1;
    /** Moves the subject up the screen, in screen heights: keeps it next to text that scrolls. */
    this.lift = 0;
  }

  resize(aspect, bands) { this.K = resolve(aspect, bands); this.aspect = aspect; }

  /** World matrix and rotation of a shape at this moment. */
  place(name, u, time, m, q) {
    const sh = SHAPES[name], { at, b } = SETS[sh.set], l = this.l;
    l.x = l.y = l.z = l.rx = l.ry = l.rz = 0; l.s = 1; l.p = null;
    sh.put(l, u, time);
    q.setFromAxisAngle(UP, b * RAD).multiply(_q2.setFromEuler(_e.set(l.rx, l.ry, l.rz, 'YXZ')));
    _v.set(l.x, l.y, l.z).applyAxisAngle(UP, b * RAD);
    m.compose(_v.set(_v.x + at[0], _v.y + at[1], _v.z + at[2]), q, _s.setScalar(l.s));
    return l;
  }

  side(s, name, u, time) {
    const side = this.blocks.set(s, this.forms.get(SHAPES[name].form));
    const l = this.place(name, u, time, side.m, _q);
    side.q.set(_q.x, _q.y, _q.z, _q.w);
    side.s = l.s;
    if (l.p) side.p.set(...l.p);
  }

  /** Point of a shape in world space, for labels that hang on it. */
  point(name, u, time, p, out) {
    this.place(name, u, time, _m, _q);
    return out.set(...p).applyMatrix4(_m);
  }

  /** The one block that is not part of any shape. */
  freeBlock(u, time) {
    const U = this.blocks.uniforms, f = U.uFree.value;
    let w = 0, s = 0.5, rot = 0, rot2 = 0;
    if (u > 29.6 && u < 35) {
      const set = SETS.steps, a = set.b * RAD, c = u - 30, i = Math.max(0, Math.min(2, floor(c)));
      const from = stepTop(i), to = stepTop(i + 1), t = c < 0 ? 0 : io(seg(0.22, 0.78, c - i));
      const size = (n) => 0.62 + n * 0.17;
      s = size(clamp01(c / 3) * 3);
      let p = [lerp(from[0], to[0], t), lerp(from[1], to[1], t) + 1.7 * bell(t) + s / 2 + 0.04, lerp(from[2], to[2], t)];
      rot = -(PI / 2) * (i + t);
      if (c < 0) { const k = seg(-0.36, -0.03, c); p[1] += 9 * (1 - k) * (1 - k); rot2 = (1 - k) * 3; w = soft(seg(-0.38, -0.3, c)); } else w = 1;
      if (u > 34) {
        // off the top step: ahead of the camera all the way down
        const k = u - 34, roll = io(seg(0.02, 0.2, k));
        p[0] += 2.6 * roll; p[1] += 0.9 * bell(seg(0, 0.2, k));
        rot -= PI * roll; rot2 = 9 * seg(0.16, 1, k);
        const y = this.o.y - set.at[1] - 1.2, g = seg(0.15, 0.3, k);
        p[1] = lerp(p[1], y, soft(g));
        p[0] = lerp(p[0], 0, soft(seg(0.2, 0.6, k))); p[2] = lerp(p[2], 0, soft(seg(0.2, 0.6, k)));
        s *= 1 - soft(seg(0.8, 0.94, k)); w = 1;
      }
      f.set(set.at[0] + p[0] * cos(a) + p[2] * sin(a), set.at[1] + p[1], set.at[2] - p[0] * sin(a) + p[2] * cos(a), w);
      _q.setFromAxisAngle(UP, a).multiply(_q2.setFromAxisAngle(BACK, rot));
      if (rot2) _q.multiply(_q2.setFromAxisAngle(RIGHT, rot2));
    } else if (u > 37.8) {
      // the delivery: carried in the beak
      this.point('birdC', u, time, [5.24, 0.02, 0], _v);
      s = 0.36 * BIG; w = soft(seg(37.86, 37.99, u));
      f.set(_v.x, _v.y, _v.z, w);
      _q2.setFromEuler(_e.set(0.4 * sin(time * 1.2), time * 0.3, 0.3 * sin(time)));
      _q.copy(_q2);
    } else { f.w = 0; U.uFreeS.value.setScalar(0); return; }
    U.uFreeQ.value.set(_q.x, _q.y, _q.z, _q.w);
    U.uFreeS.value.setScalar(s);
  }

  /**
   * @param {number} u film position
   * @param {number} time seconds
   * @param {{x:number,y:number,push:number}} ptr pointer, -1..1, and how hard it moves
   */
  update(u, time, ptr) {
    const { stage, blocks, o, K } = this, U = blocks.uniforms;
    u = Math.max(0, Math.min(LAST, u));
    this.u = u;
    const i = Math.min(LAST - 1, floor(u)), t = u - i;

    /* camera */
    o.rush = 0; o.pan = 0;
    (MOVES[i] || glide)(t, K[i], K[i + 1], o);
    const calm = 1 - Math.min(1, o.rush * 1.4 + abs(o.pan) * 3);
    const az = (o.az + (ptr.x * 3.2 + sin(time * 0.21) * 1.1) * calm) * RAD;
    const el = (o.el + (-ptr.y * 2.2 + sin(time * 0.27) * 0.6) * calm) * RAD;
    const cam = stage.camera;
    cam.position.set(o.x + o.d * sin(az) * cos(el), o.y + o.d * sin(el), o.z + o.d * cos(az) * cos(el));
    cam.quaternion.setFromAxisAngle(UP, az).multiply(_q.setFromAxisAngle(RIGHT, -el)).multiply(_q2.setFromAxisAngle(BACK, o.r * RAD));
    cam.fov = o.f;
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] = -o.sx;
    cam.projectionMatrix.elements[9] = -o.sy - 2 * this.lift;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld(true);

    /* worlds */
    const wa = KEYS[i].world, wb = KEYS[i + 1].world;
    const [type, wt, cx, cy, an] = wa === wb ? [0, 0, 0.5, 0.5, 0] : WIPES[i](t, o);
    stage.setWorld(wa, wb, wt, type, cx, cy, an);
    this.world = wt > 0.5 ? wb : wa;

    /* light follows the set */
    stage.focus.set(o.x, o.y, o.z);
    stage.lightExtent = o.e;
    stage.spinLight(o.b * RAD);
    stage.shared.uFog.value.set(o.d + 9 * o.k, 46 * o.k);
    const inTunnel = i === 3 ? bell(seg(0.2, 0.84, t)) : 0;
    stage.shared.uShadowOn.value = 1 - Math.min(1, inTunnel * 1.6);
    // pictures need seamless blocks, everything else soft edges
    const flat = soft(seg(20.5, 20.9, u)) * (1 - soft(seg(26.1, 26.4, u)));
    blocks.uBevel.value = lerp(0.016 * o.k, 0, flat);
    stage.ao.configuration.aoRadius = 0.75 * o.k;

    stage.shared.uClear.value.set(o.cl, max(o.cs, 1e-3), o.cl > 0.01 ? 1 : 0);

    /* post */
    const fu = stage.final.material.uniforms;
    fu.uRush.value = o.rush;
    fu.uRushC.value.set(0.5 + o.sx / 2, 0.5 + o.sy / 2);
    fu.uPan.value.set(o.pan, 0);

    /* shapes */
    let f = FLIGHTS[FLIGHTS.length - 1];
    for (const x of FLIGHTS) if (u < x[3]) { f = x; break; }
    const m = seg(f[2], f[3], u);
    if (m < 1) this.side('a', f[0], u, time);
    if (m > 0) this.side('b', f[1], u, time);
    U.uMix.value = m;
    U.uFly.value.set(...f[4]); U.uFly2.value.set(...f[5]);
    U.uDir.value.set(...f[6]); U.uAxis.value.set(...f[7]);
    U.uTime.value = time;
    this.freeBlock(u, time);

    /* pictures on the wall */
    if (u > 20 && u < 27.05) {
      const c = Math.max(0, Math.min(4, floor(u - 21)));
      const a = this.images[c], b = this.images[c + 1];
      if (a) stage.shared.uImg0.value = a;
      if (b || a) stage.shared.uImg1.value = b || a; // the next picture may still be loading
      stage.shared.uImgOn.value = a ? 1 : 0;
    }

    /* pointer pushes blocks aside */
    _v.set(ptr.x, ptr.y, 0.5).unproject(cam).sub(cam.position).normalize();
    U.uRo.value.copy(cam.position);
    U.uRd.value.copy(_v);
    U.uPush.value.set(ptr.push * calm, 1.25 * o.k);
  }
}
