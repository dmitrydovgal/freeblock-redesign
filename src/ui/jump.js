/** Covers the screen with blocks, runs `swap`, and takes them away again. */
export function createJump(root) {
  let cells = [], cols = 0, rows = 0;
  const build = () => {
    const wide = innerWidth > innerHeight;
    cols = wide ? 14 : 7; rows = Math.max(4, Math.round((innerHeight / innerWidth) * cols));
    root.style.setProperty('--c', cols); root.style.setProperty('--l', rows);
    root.replaceChildren(...(cells = Array.from({ length: cols * rows }, () => document.createElement('i'))));
  };
  const run = (from, to, edge) => Promise.all(cells.map((c, i) => {
    const x = (i % cols) / cols, y = Math.floor(i / cols) / rows;
    c.style.background = getComputedStyle(root).getPropertyValue('--cover');
    return c.animate([{ transform: `scale(${from})` }, { transform: `scale(${to})` }], {
      duration: 300, delay: (edge ? 1 - y : y) * 170 + ((Math.sin(x * 91 + y * 47) + 1) / 2) * 190, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'both',
    }).finished;
  }));
  return async (color, swap) => {
    build();
    root.style.setProperty('--cover', color); root.style.visibility = 'visible';
    await run(0, 1.02, true);
    await swap();
    await run(1.02, 0, true);
    root.style.visibility = ''; root.replaceChildren();
  };
}
