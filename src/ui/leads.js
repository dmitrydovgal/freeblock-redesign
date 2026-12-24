import * as THREE from 'three';

const NS = 'http://www.w3.org/2000/svg';

/** Thin lines from words to the parts of the 3D scene they talk about. */
export class Leads {
  constructor(svg, film) {
    this.film = film; this.v = new THREE.Vector3();
    this.items = [...document.querySelectorAll('[data-lead]')].map((el) => {
      const [shape, ...p] = el.dataset.lead.split(',');
      const path = svg.appendChild(document.createElementNS(NS, 'path')), dot = svg.appendChild(document.createElementNS(NS, 'rect'));
      if (shape === 'cube') { path.classList.add('is-flat'); dot.classList.add('is-flat'); } // no room for these on a phone
      path.setAttribute('pathLength', 1); path.setAttribute('stroke-dasharray', '1 1');
      dot.setAttribute('width', 9); dot.setAttribute('height', 9);
      return { el, cue: el.closest('.cue'), target: el.querySelector('.d') || el, shape, p: p.map(Number), path, dot, k: 0, box: null };
    });
  }

  resize() { for (const i of this.items) i.box = null; }

  update(u, time, dt, camera, w, h) {
    this.items.forEach((it, n) => {
      const on = it.cue.classList.contains('is-in');
      it.wait = on ? Math.max(0, (it.wait ?? 0.5 + n * 0.12) - dt) : 0.5 + (n % 4) * 0.12;
      it.k += ((on && !it.wait ? 1 : 0) - it.k) * (1 - Math.exp(-dt * (on ? 4.2 : 16)));
      const show = it.k > 0.004;
      if (it.shown !== show) { it.shown = show; it.path.style.display = it.dot.style.display = show ? '' : 'none'; if (!show) it.box = null; }
      if (!show) return;
      // measured without the text's own entrance offset
      const b = it.box ||= it.target.getBoundingClientRect();
      const v = this.film.point(it.shape, u, time, it.p, this.v).project(camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h;
      if (w < h) { // on a phone the word stands above or below its part
        const px = Math.max(b.left + 5, Math.min(b.right - 5, x)), py = y > b.bottom ? b.bottom + 10 : b.top - 10;
        it.path.setAttribute('d', `M${px.toFixed(1)} ${py.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`);
      } else {
        const right = b.left > w / 2, x0 = right ? b.left - 14 : b.right + 14, y0 = (b.top + b.bottom) / 2;
        const bend = right ? Math.max(x, x0 - Math.abs(y - y0) * 0.6 - 26) : Math.min(x, x0 + 26 + Math.max(0, x - x0) * 0.35);
        it.path.setAttribute('d', `M${x0.toFixed(1)} ${y0.toFixed(1)}H${bend.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`);
      }
      it.path.setAttribute('stroke-dashoffset', (1 - it.k).toFixed(4));
      const s = Math.max(0, it.k * 1.6 - 0.6);
      it.dot.setAttribute('transform', `translate(${(x - 4.5 * s).toFixed(1)} ${(y - 4.5 * s).toFixed(1)}) scale(${s.toFixed(3)})`);
    });
  }
}
