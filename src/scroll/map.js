import { clamp01, lerp } from '../gl/util.js';

const px = (cs, name) => parseFloat(cs.getPropertyValue(name)) || 0;

/** Ties the scroll position in pixels to the position in the film, both ways. */
export class FilmMap {
  constructor(sections) {
    this.secs = sections.map((el) => ({ el, id: el.id, flow: el.classList.contains('flow'), keys: el.dataset.keys.split(',').map(Number) }));
  }

  measure() {
    const P = (this.points = []);
    // where scrolling may come to rest; `free` = below it text scrolls by itself
    const R = (this.stops = []);
    const vh = innerHeight, y0 = scrollY;
    for (const s of this.secs) {
      const box = s.el.getBoundingClientRect(), top = box.top + y0, cs = getComputedStyle(s.el);
      s.top = top; s.height = box.height;
      if (!s.flow) {
        const step = px(cs, '--step'), unit = box.height / ((s.keys.length - 1) * step + px(cs, '--tail'));
        s.keys.forEach((k, i) => { P.push([top + i * step * unit, k]); R.push({ y: top + i * step * unit, free: false }); });
        const hold = px(cs, '--hold');
        if (hold) P.push([P[P.length - 1][0] + hold * unit, s.keys[s.keys.length - 1]]);
      } else if (s.keys.length === 1) {
        // the content scrolls past while the film stands still
        const end = Math.max(top + 1, top + box.height - vh);
        P.push([top, s.keys[0]], [end, s.keys[0]]);
        R.push({ y: top, free: true }, { y: end, free: false });
      } else {
        P.push([top, s.keys[0]], [top + vh * 0.12, s.keys[0]], [top + vh * 0.95, s.keys[1]], [top + box.height, s.keys[1]]);
        R.push({ y: top, free: true });
      }
    }
    this.pinEnd = this.secs.filter((s) => !s.flow).reduce((m, s) => Math.max(m, s.top + s.height), 0);
    return this;
  }

  u(y) {
    const P = this.points;
    if (y <= P[0][0]) return P[0][1];
    for (let i = 1; i < P.length; i++) if (y < P[i][0]) return lerp(P[i - 1][1], P[i][1], clamp01((y - P[i - 1][0]) / (P[i][0] - P[i - 1][0])));
    return P[P.length - 1][1];
  }

  y(u) {
    const P = this.points;
    for (let i = 0; i < P.length; i++) {
      if (P[i][1] === u) return P[i][0];
      if (P[i][1] > u) return i ? lerp(P[i - 1][0], P[i][0], (u - P[i - 1][1]) / (P[i][1] - P[i - 1][1])) : P[0][0];
    }
    return P[P.length - 1][0];
  }

  /** Is this scroll position inside a section whose content scrolls by itself? */
  flows(y) {
    return this.secs.some((s) => s.flow && y >= s.top - 2) || y > this.points[this.points.length - 1][0];
  }
}
