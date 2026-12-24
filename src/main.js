import * as THREE from 'three';
import Lenis from 'lenis';
import { Stage, WORLDS } from './gl/stage.js';
import { Blocks } from './gl/blocks.js';
import { createForms } from './gl/forms.js';
import { Journey } from './gl/journey.js';
import { FilmMap } from './scroll/map.js';
import { Steps } from './scroll/steps.js';
import { Cues } from './ui/cues.js';
import { Leads } from './ui/leads.js';
import { initMenu } from './ui/menu.js';
import { initForm } from './ui/form.js';
import { createJump } from './ui/jump.js';

const html = document.documentElement, body = document.body;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ASSETS = import.meta.env.BASE_URL;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// phones and small tablets get fewer, larger blocks and no ambient occlusion
const lite = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 640;

const hooks = {};
initMenu({ onOpen: () => hooks.pause?.(true), onClose: () => hooks.pause?.(false) });
initForm();

if (html.classList.contains('film')) {
  start().catch((e) => { console.warn('3D scene is off:', e); plain(); });
}

/** No usable WebGL: the page is an ordinary document. */
function plain() {
  hooks.stop?.();
  html.classList.remove('film', 'is-loading');
  body.dataset.world = 'blue';
}

async function start() {
  /* ------------------------------------------------------------- scene */
  const canvas = $('#gl');
  const [count, texW] = lite ? [64 * 72, 64] : [128 * 72, 128];
  const stage = new Stage(canvas, { mobile: lite });
  if (!stage.renderer.extensions.has('EXT_color_buffer_float')) throw new Error('float render targets are not supported');
  const blocks = new Blocks(count, texW, { shadowTaps: lite ? 5 : 10 });
  stage.setBlocks(blocks);
  const forms = createForms({ count, texW, lite });
  const film = new Journey(stage, blocks, forms);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); plain(); });

  /* ----------------------------------------------------------- quality */
  // [pixel ratio cap, ambient occlusion]: one level down when frames come late, back up once there is time again
  const LEVELS = lite ? [[1.7, 0], [1.3, 0], [1, 0], [0.8, 0]] : [[1.5, 1], [1.2, 1], [1, 1], [1, 0], [0.8, 0]];
  const ratio = (l) => Math.min(devicePixelRatio || 1, LEVELS[l][0], Math.sqrt((lite ? 1.6e6 : 4.2e6) / (innerWidth * innerHeight)));
  let level = 0, best = 0, climbed = false, W = 0, H = 0;
  const fit = () => {
    // the browser bar on phones changes the height all the time: only react to real changes
    const h = canvas.clientHeight, w = canvas.clientWidth;
    W = w; H = h;
    stage.useAO = !!LEVELS[level][1];
    stage.resize(w, h, ratio(level));
    film.resize(w / h, w < h ? cues.bands(map.secs, top.offsetHeight, h) : null);
  };
  /** Moves to the nearest level that really looks different on this screen. */
  const shift = (by) => {
    let to = level + by;
    while (LEVELS[to] && ratio(to) === ratio(level) && LEVELS[to][1] === LEVELS[level][1]) to += by;
    if (!LEVELS[to]) return false;
    level = to; fit();
    return true;
  };
  // How often this browser draws at all, taken while loading. A battery saver may halve it, and a cheaper picture would not help then.
  const beats = [];
  let pace = 1 / 60;
  requestAnimationFrame(function beat(t) { beats.push(t); if (!running && beats.length < 600) requestAnimationFrame(beat); });

  /* ------------------------------------------------------------ scroll */
  const map = new FilmMap($$('[data-keys]'));
  const lenis = new Lenis({ autoRaf: false, lerp: 0.1, smoothKeyboard: true, virtualScroll: (e) => steps.gesture(e) });
  const steps = new Steps(lenis, map);
  const cues = new Cues($('main')), leads = new Leads($('#leads'), film);
  const footer = $('.foot'), top = $('.top'), rail = $$('.rail a'), railBox = $('.rail'), list = $$('.sv-list button');
  let footTop = Infinity;
  const measure = () => {
    fit(); map.measure(); leads.resize();
    footTop = footer.getBoundingClientRect().top + scrollY;
  };

  /* ----------------------------------------------------------- pointer */
  const ptr = { x: 0, y: 0, push: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const x = (e.clientX / innerWidth) * 2 - 1, y = 1 - (e.clientY / innerHeight) * 2;
    ptr.push = Math.min(1, ptr.push + Math.hypot(x - ptr.tx, y - ptr.ty) * 1.5);
    ptr.tx = x; ptr.ty = y;
  }, { passive: true });

  /* ------------------------------------------------------------- frame */
  let u = 0, then = 0, time = 0, dir = 1, running = false, raf = 0, slow = 0, frames = 0, good = 0, grace = 90, shown = '';
  const mood = (w) => { if (w !== shown) { shown = w; body.dataset.world = w; } };
  // film position where each section begins, and its first and last frame
  const SECT = [3.55, 7.5, 19.5, 20.5, 26.5, 29.5, 34.5, 36.5, 37.5, 99], SPAN = [[0, 3], [4, 7], [8, 19], [19.6, 20], [21, 26], [27, 29], [30, 34], [35, 36], [36.6, 37], [38, 39]];
  let section = -1, service = -1, part = -1;
  // where text scrolls past the picture, the subject goes with it
  const faq = map.secs.find((s) => s.id === 'questions'), last = map.secs[map.secs.length - 1];
  const lift = (y, u) => {
    if (y > last.top + last.height - H) return (y - last.top - last.height + H) / H;
    if (W < H && y > faq.top && u < 38) return Math.min(1.1, (y - faq.top) / H) * (1 - Math.max(0, Math.min(1, (u - 37.45) / 0.4)));
    return 0;
  };

  function frame(ms) {
    raf = requestAnimationFrame(frame);
    const real = (ms - then) / 1000 || 0, dt = Math.min(0.05, real);
    then = ms; time += dt;
    lenis.raf(ms);
    const y = lenis.scroll, aim = calm ? Math.round(map.u(y)) : map.u(y);
    const before = u;
    if (calm) { if (aim !== u) cut(aim); } else {
      u += (aim - u) * (1 - Math.exp(-dt * (steps.busy ? 15 : 10)));
      if (Math.abs(aim - u) < 1e-4) u = aim;
    }
    if (Math.abs(u - before) > 1e-5) dir = u > before ? 1 : -1;
    ptr.x += (ptr.tx - ptr.x) * (1 - Math.exp(-dt * 6)); ptr.y += (ptr.ty - ptr.y) * (1 - Math.exp(-dt * 6));
    ptr.push *= Math.exp(-dt * 2.6);

    cues.update(u, dir, W < H);
    const s = SECT.findIndex((e) => u < e);
    if (s !== section) { section = s; rail.forEach((a, i) => { a.classList.toggle('on', i === s); i === s ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); }); }
    const [s0, s1] = SPAN[s], p = Math.round(Math.max(0, Math.min(1, (u - s0 + 0.25) / (s1 - s0 + 0.25))) * 100) / 100;
    if (p !== part) { part = p; railBox.style.setProperty('--p', p); }
    const sv = Math.max(0, Math.min(11, Math.round(u - 8)));
    if (sv !== service) { service = sv; list.forEach((b, i) => b.classList.toggle('on', i === sv)); }

    // the footer covers the canvas: nothing to draw
    const inFoot = y > footTop - 60;
    if (y < footTop) {
      film.lift = lift(y, u);
      film.update(u, calm ? 0.9 : time, ptr);
      leads.update(u, calm ? 0.9 : time, dt, stage.camera, W, H);
      stage.render(time);
    }
    mood(inFoot ? 'ink' : film.world);
    railBox.classList.toggle('is-off', y > footTop - H * 0.6);
    top.classList.toggle('is-away', map.flows(y - 40) && lenis.direction > 0 && y > 200);
    top.classList.toggle('is-solid', map.flows(y - 60));

    // adaptive quality
    if (grace > 0) grace--;
    else if (real < 0.2 && y < footTop) {
      slow += real; frames++;
      if (frames === 50) {
        const late = slow / frames / pace;
        slow = frames = 0;
        good = late < 1.15 ? good + 1 : 0;
        if (late > 1.35) {
          if (climbed) best = level + 1; // this level was tried again and is still too much
          climbed = false;
          if (shift(1)) grace = 40;
        } else if (good >= 3 && level > best && u === aim) { climbed = shift(-1); good = 0; grace = 40; }
      }
    }
  }
  const run = (on) => { if (on === running) return; running = on; if (on) { then = performance.now(); raf = requestAnimationFrame(frame); } else cancelAnimationFrame(raf); };
  let cutting = false;
  const cut = (to) => { // reduced motion: a plain crossfade between composed frames
    if (cutting) return;
    cutting = true; canvas.classList.add('is-cut');
    setTimeout(() => { u = Math.round(map.u(lenis.scroll)); canvas.classList.remove('is-cut'); cutting = false; }, 260);
  };
  hooks.stop = () => { run(false); lenis.destroy(); };
  hooks.pause = (on) => { steps.enabled = !on; on ? lenis.stop() : lenis.start(); };

  /* -------------------------------------------------------- navigation */
  const jump = createJump($('#jump'));
  let jumping = false, wish = null;
  async function goTo(y) {
    if (jumping) { wish = y; return; }
    y = Math.max(0, Math.min(y, lenis.limit));
    const far = Math.abs(map.u(y) - map.u(lenis.scroll)) > 1.05 || Math.abs(y - lenis.scroll) > H * 3;
    clearTimeout(steps.timer);
    if (!far) { lenis.scrollTo(y, { duration: 1.3, easing: (t) => 1 - Math.pow(1 - t, 2.2), force: true }); return; }
    jumping = true; steps.enabled = false;
    const land = () => {
      lenis.scrollTo(y, { immediate: true, force: true });
      u = map.u(y); dir = 1; grace = 60;
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    };
    const world = y >= footTop - H ? 'ink' : $$('[data-keys]').findLast((s) => s.offsetTop <= y + 4)?.dataset.world || 'blue';
    if (calm) await land(); else await jump(WORLDS[world].bg[0], land);
    jumping = false; steps.enabled = true;
    if (wish !== null) { const to = wish; wish = null; if (Math.abs(to - y) > 2) goTo(to); }
  }
  const goToSection = (id) => {
    const s = map.secs.find((x) => x.id === id);
    if (!s) return false;
    goTo(map.y(s.keys[0]));
    return true;
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (a && !e.ctrlKey && !e.metaKey && goToSection(a.hash.slice(1))) {
      e.preventDefault();
      history.replaceState(null, '', a.hash === '#hero' ? location.pathname + location.search : a.hash);
      const el = document.getElementById(a.hash.slice(1));
      el.tabIndex = -1; el.focus({ preventScroll: true });
    }
    const go = e.target.closest('[data-go]');
    if (go) goTo(map.y(+go.dataset.go));
  });
  // tabbing into text that is not on stage yet brings its frame up
  document.addEventListener('focusin', (e) => {
    if (!e.target.matches(':focus-visible')) return;
    const k = cues.keyFor(e.target, u, W < H);
    if (k !== null) requestAnimationFrame(() => goTo(map.y(k)));
  });

  /* ----------------------------------------------------------- ribbons */
  for (const t of $$('.rb-t')) for (const li of [...t.children]) {
    const c = li.cloneNode(true);
    c.setAttribute('aria-hidden', 'true'); $('a', c).tabIndex = -1;
    t.append(c);
  }

  /* ----------------------------------------------------------- loading */
  const num = $('.loader-num'), loader = $('#loader');
  let done = 0, seen = 0;
  const total = forms.names.length + 3;
  const count$ = setInterval(() => { seen += Math.max(0.4, ((done / total) * 100 - seen) * 0.22); seen = Math.min(seen, (done / total) * 100); num.textContent = Math.round(seen); }, 33);
  const tick = () => { done++; };
  const fonts = Promise.race([
    Promise.all([document.fonts.load('900 60px "FB Display"', 'Б1'), document.fonts.load('500 16px Onest', 'Бb')]),
    new Promise((r) => setTimeout(r, 2500)),
  ]).then(tick, tick);
  measure();
  await Promise.all([fonts, stage.warm().then(tick), forms.build(forms.names, tick)]);
  await blocks.prime(stage.renderer, forms.get('bird'));
  forms.names.forEach((n) => stage.renderer.initTexture(forms.get(n).texture));

  // pictures for the case wall are not needed for the first screen
  ['metaswap', 'beexpay', 'awex', 'sawa', 'ninja', 'pinot'].forEach((n, i) => new THREE.TextureLoader().load(`${ASSETS}cases/${n}.webp`, (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    stage.renderer.initTexture(t); film.images[i] = t;
  }));

  measure(); lenis.resize();
  // a link to a section opens on its first frame; after a reload the browser has already returned to the old place
  const entry = map.secs.find((x) => '#' + x.id === location.hash);
  if (entry && (scrollY < 2 || performance.getEntriesByType('navigation')[0]?.type === 'navigate')) lenis.scrollTo(map.y(entry.keys[0]), { immediate: true, force: true });
  u = calm ? Math.round(map.u(lenis.scroll)) : map.u(lenis.scroll);
  const opening = u < 0.5 && !calm;
  blocks.uniforms.uIntro.value = opening ? 0 : 1;
  film.update(u, time, ptr); await stage.first(); // behind the loader
  tick();
  await new Promise((r) => setTimeout(r, opening ? 260 : 60));
  clearInterval(count$); num.textContent = 100;
  await new Promise((r) => setTimeout(r, opening ? 200 : 0));

  html.classList.remove('is-loading'); loader.classList.add('is-out');
  setTimeout(() => loader.remove(), 1000);
  html.style.setProperty('--wait', opening ? '900ms' : '60ms');
  setTimeout(() => html.style.removeProperty('--wait'), 2600);
  if (opening) {
    blocks.uniforms.uIntroC.value.set(film.o.x, film.o.y, film.o.z);
    const t0 = performance.now();
    (function assemble() {
      const k = Math.min(1, (performance.now() - t0) / 2700);
      blocks.uniforms.uIntro.value = k;
      if (k < 1) requestAnimationFrame(assemble);
    })();
  }
  const gaps = beats.slice(1).map((t, i) => t - beats[i]).sort((a, b) => a - b);
  pace = Math.min(1 / 28, Math.max(1 / 60, gaps[Math.floor(gaps.length * 0.15)] / 1000 || 0));
  run(true);

  let width = innerWidth, height = innerHeight;
  addEventListener('resize', () => {
    if (lite && innerWidth === width && Math.abs(innerHeight - height) < 160) return;
    width = innerWidth; height = innerHeight;
    const keep = map.u(lenis.scroll), flow = map.flows(lenis.scroll);
    measure(); lenis.resize();
    if (!flow) { lenis.scrollTo(map.y(keep), { immediate: true, force: true }); u = map.u(lenis.scroll); }
  });
  document.fonts.ready.then(() => { map.measure(); });
  new ResizeObserver(() => { map.measure(); footTop = footer.getBoundingClientRect().top + scrollY; lenis.resize(); }).observe($('main'));
  document.addEventListener('visibilitychange', () => { then = performance.now(); grace = 60; });

  if (import.meta.env.DEV) Object.assign(window, { __fb: { film, stage, blocks, lenis, map, steps, cues, get u() { return u; }, get level() { return level; }, goTo, run, at(v) { lenis.scrollTo(map.y(v), { immediate: true, force: true }); u = v; } } });
}
