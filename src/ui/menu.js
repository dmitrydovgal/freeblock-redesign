/** Full-screen menu on a native dialog: focus trap and Escape come for free. */
export function initMenu({ onOpen, onClose } = {}) {
  const menu = document.getElementById('menu');
  document.querySelectorAll('[data-menu]').forEach((b) => {
    b.setAttribute('aria-haspopup', 'dialog');
    b.addEventListener('click', () => {
      menu.showModal(); onOpen?.();
      const at = b.dataset.menu === 'company' && document.getElementById('menu-company');
      menu.scrollTop = 0;
      if (at) at.scrollIntoView({ block: 'nearest' });
    });
  });
  menu.querySelector('[data-close]').addEventListener('click', () => menu.close());
  menu.addEventListener('close', () => onClose?.());
}
