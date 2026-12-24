import { rng, morton } from './util.js';
import { bird } from './formations/bird.js';
import * as S from './formations/shapes.js';
import { icon, groundTiles, ICONS } from './formations/icons.js';

/**
 * Every shape of the page by name. Shapes are built on demand and kept; `lite`
 * makes each of them out of fewer, larger blocks.
 */
export function createForms({ count, texW, lite }) {
  const rand = rng(7);
  const order = (v) => morton(v[0], v[1], v[2], [-6, -4, -7], 14);
  const n = (full, small) => (lite ? small : full);

  // Services stand on one tiled ground and each next one is turned by 90 degrees.
  // The tiles are turned back, so they do not move while the sculptures change.
  const ground = groundTiles(rand, n(0.25, 0.36));
  const turned = [0, 1, 2, 3].map((r) => ground.map(([p, s, t]) => {
    let [x, y, z] = p;
    for (let i = 0; i < r; i++) [x, z] = [-z, x];
    return [[x, y, z], s, t];
  }));

  const num = (text, o) => () => S.digits(rand, text, { depth: n(5, 3), ...o });
  const make = {
    bird: () => bird(rng(11), { d: n(0.1, 0.148) }),
    birdX: () => bird(rng(11), { d: n(0.1, 0.148), explode: 1 }),
    cube: () => S.nestedCube(rand, { k: n(1, 0.7) }),
    tunnel: () => S.tunnel(rand, { count: Math.round(count * 0.87) }),
    n88: num('88'), n51: num('51'), n137: num('137', { height: 5 }), n8: num('8', { height: 6.2, depth: n(8, 4) }),
    orb: () => S.orb(rand, { count: n(6500, 3500) }),
    wall: () => S.wall(rand, { n: n(88, 60) }),
    flock: () => S.flock(rand, { count: n(7000, 3600) }),
    stairs: () => S.stairs(rand, { p: n(0.25, 0.3) }),
    chain: () => S.chain(rand, { pitch: n(0.165, 0.235) }),
    ask: () => S.question(rand),
  };
  ICONS.forEach((name, i) => { make['s' + i] = () => icon(name, turned[i % 4], { max: count - ground.length - 40 }); });

  const cache = new Map();
  let birdKeys = null;
  const get = (name) => {
    let f = cache.get(name);
    if (f) return f;
    f = make[name]();
    if (name === 'birdX') {
      // sorted exactly like the whole bird: every block keeps its number and only moves apart
      birdKeys ||= make.bird().items.map(order);
      f.pack(count, texW, rand, (v, i) => birdKeys[i]);
    } else f.pack(count, texW, rand, order);
    cache.set(name, f);
    return f;
  };
  return {
    get,
    /** Builds shapes one by one, giving the page a chance to breathe in between. */
    async build(names, onStep) {
      for (const name of names) {
        get(name);
        onStep?.();
        await new Promise((r) => setTimeout(r));
      }
    },
    names: Object.keys(make),
  };
}
