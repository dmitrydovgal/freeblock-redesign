/*
 * Anchor scroll.
 * In the hero one gesture is one step: three composed frames after the first
 * one, and a fourth step that flies through the screen into the next block.
 * Further down the page scrolls freely, but a move that was started always
 * plays to its next frame, so nobody is left in the middle of a transition.
 */
const HERO_END = 4;
const QUIET = 130;                       // ms without events that separate two gestures
const LEG = [1.55, 1.65, 1.7, 3.0];      // seconds for each hero step
const LONG = [3, 7, 19, 20, 26, 29, 34, 36, 37]; // frames with a big camera move after them
const easeStep = (t) => 1 - Math.pow(1 - t, 1.35);
const easeFly = (t) => t;
const easeSettle = (t) => 1 - Math.pow(1 - t, 1.7);

export class Steps {
  constructor(lenis, map) {
    this.lenis = lenis; this.map = map;
    this.busy = false; this.last = 0; this.lastSize = 0; this.sum = 0; this.touch = 0; this.spent = false; this.dir = 0; this.enabled = true;
    addEventListener('touchstart', () => { this.held = true; clearTimeout(this.timer); }, { passive: true });
    for (const e of ['touchend', 'touchcancel']) addEventListener(e, () => { this.held = false; this.arm(170); }, { passive: true });
  }

  get end() { return this.map.y(HERO_END); }
  index() { return Math.round(Math.min(HERO_END, this.map.u(this.lenis.scroll))); }

  /** Lenis asks before every wheel, touch and key event. `false` means we handled it. */
  gesture = ({ deltaY, event }) => {
    if (!this.enabled) return true;
    if (event.ctrlKey || event.target?.closest?.('[data-lenis-prevent]')) return true;
    const y = this.lenis.scroll, end = this.end, type = event.type;
    if (type === 'touchstart') { this.touch = 0; this.spent = false; return !this.busy; }
    // one touch is one step, however long the finger keeps moving
    if (this.busy || (this.spent && type === 'touchmove')) { this.eat(event); this.note(deltaY); return false; }
    const inside = y < end - 2, back = Math.abs(y - end) <= 2;

    if (!inside && !(back && deltaY < 0)) { this.dir = Math.sign(deltaY) || this.dir; if (type !== 'touchmove') this.arm(140); return true; }

    if (type === 'touchmove') {
      this.eat(event);
      this.touch += deltaY;
      if (Math.abs(this.touch) > 34) { this.spent = true; this.step(Math.sign(this.touch)); }
      return false;
    }
    if (type === 'touchend') return false;
    if (type === 'keydown') {
      if (event.key === 'End' || event.key === 'Home') return true;
      this.eat(event); this.step(Math.sign(deltaY)); return false;
    }
    // wheel: a new gesture starts after a pause or when the wheel clearly speeds up again
    this.eat(event);
    const now = performance.now(), size = Math.abs(deltaY), gap = now - this.last;
    const fresh = gap > QUIET || size > this.lastSize * 1.35 + 6 || (size >= 90 && gap > 40);
    this.note(deltaY);
    if (gap > QUIET) this.sum = 0;
    if (!fresh) return false;
    this.sum += deltaY;
    if (Math.abs(this.sum) >= 6) { const d = Math.sign(this.sum); this.sum = 0; this.step(d); }
    return false;
  };

  note(d) { this.last = performance.now(); this.lastSize = Math.abs(d); }
  eat(e) { if (e.cancelable) e.preventDefault(); }

  step(dir) {
    if (!dir) return;
    const i = this.index(), to = Math.max(0, Math.min(HERO_END, i + dir));
    if (to !== i || Math.abs(this.map.y(to) - this.lenis.scroll) > 2) this.go(to, Math.min(i, to));
  }

  go(to, leg) {
    this.busy = true; this.dir = Math.sign(this.map.y(to) - this.lenis.scroll);
    clearTimeout(this.timer);
    const done = () => { this.busy = false; this.last = performance.now(); };
    this.lenis.scrollTo(this.map.y(to), { duration: LEG[leg], easing: leg === 3 ? easeFly : easeStep, lock: true, force: true, onComplete: done });
  }

  /** After the last event: finish the move that is under way. */
  arm(ms) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.settle(), ms);
  }

  settle() {
    if (!this.enabled || this.busy || this.held || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { lenis, map } = this, y = lenis.scroll;
    if (y < this.end - 2) {
      const u = map.u(y);
      if (Math.abs(u - Math.round(u)) < 0.01) return; // already on a frame: a finger lifted late is not another step
      this.go(this.dir < 0 ? Math.floor(u) : Math.ceil(u), Math.min(3, Math.floor(u)));
      return;
    }
    const aim = lenis.targetScroll ?? y, S = map.stops;
    let i = 0;
    while (i < S.length - 1 && S[i + 1].y <= aim + 2) i++;
    if (S[i].free) return; // text scrolls here, not the film
    const a = S[i].y, b = S[i + 1].y;
    const to = this.dir >= 0 ? (aim - a <= 3 ? a : b) : (b - aim <= 3 ? b : a);
    const now = map.u(y), end = map.u(to), left = Math.abs(end - now);
    if (Math.abs(to - y) < 2) return;
    const long = LONG.includes(Math.min(end, Math.floor(now)));
    lenis.scrollTo(to, { duration: Math.max(0.55, (long ? 2.5 : 1.25) * Math.pow(Math.min(1, left), 0.6) + Math.max(0, left - 1) * 0.3), easing: easeSettle });
  }
}
