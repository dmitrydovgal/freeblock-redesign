const LEAD = 0.14; // text leaves a little before the picture does

/** Shows and hides text by film position. All motion lives in CSS; this only sets the state. */
export class Cues {
  constructor(root) {
    const range = (v) => v && v.split(',').map(Number);
    // [in, in when scrolling back, out when scrolling on, out]: early exits, but a composed frame always keeps its text
    const span = (v) => { const r = range(v); return r && [r[0], Math.min(r[0] + LEAD, Math.ceil(r[0]) - 0.03), Math.max(r[1] - LEAD, Math.floor(r[1]) + 0.03), r[1]]; };
    this.items = [...root.querySelectorAll('[data-cue]')].map((el) => ({ el, wide: span(el.dataset.cue), tall: span(el.dataset.cueTall), state: '' }));
    for (const q of root.querySelectorAll('[data-words] p')) {
      const words = q.textContent.trim().split(/\s+/);
      q.setAttribute('aria-label', words.join(' '));
      q.innerHTML = words.map((w, i) => `<span class="w" aria-hidden="true"><span style="--w:${i}">${w.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span></span>`).join(' ');
    }
    // blocks in the normal flow of the page appear when they are scrolled into view
    this.io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) e.target.classList.add('is-in'); }), { threshold: 0.12 });
    root.querySelectorAll('[data-io]').forEach((el) => this.io.observe(el));
  }

  range(c, tall) { return (tall && c.tall) || c.wide; }

  update(u, dir, tall) {
    for (const c of this.items) {
      const [lo, loBack, hiOn, hi] = this.range(c, tall);
      const state = u < (dir < 0 ? loBack : lo) ? '' : u > (dir > 0 ? hiOn : hi) ? 'is-past' : 'is-in';
      if (state === c.state) continue;
      if (c.state) c.el.classList.remove(c.state);
      if (state) c.el.classList.add(state);
      c.state = state;
    }
  }

  /**
   * Portrait screens: for every composed frame, the widest free band between the
   * header, the texts and the bottom edge, as fractions of the screen height.
   */
  bands(sections, head, h) {
    const out = {};
    for (const s of sections) for (const k of s.keys) {
      const rows = [[0, head]];
      for (const c of this.items) {
        if (!s.el.contains(c.el)) continue;
        const [lo, , , hi] = this.range(c, true);
        if (k < lo || k > hi || c.el.classList.contains('more')) continue;
        let y = 0, e = c.el;
        while (e && e !== s.el && !e.classList.contains('pin')) { y += e.offsetTop; e = e.offsetParent; }
        rows.push([y, y + c.el.offsetHeight]);
      }
      rows.sort((a, b) => a[0] - b[0]);
      let end = 0, best = [0, 0];
      for (const [a, b] of [...rows, [h, h]]) { if (a - end > best[1] - best[0]) best = [end, a]; end = Math.max(end, b); }
      out[k] = [best[0] / h, best[1] / h];
    }
    return out;
  }

  /** The film position at which an element is on stage. */
  keyFor(el, u, tall) {
    const c = this.items.find((x) => x.el.contains(el));
    if (!c || c.state === 'is-in') return null;
    const [lo, , , hi] = this.range(c, tall);
    return u < lo ? Math.max(0, Math.ceil(lo)) : Math.floor(hi);
  }
}
