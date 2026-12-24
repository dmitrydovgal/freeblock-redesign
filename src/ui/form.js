/** The enquiry form. Same fields, endpoint and answers as on the current site. */
export function initForm() {
  const form = document.getElementById('form');
  const button = form.querySelector('[type="submit"]'), label = button.firstElementChild, status = form.querySelector('.status');
  const ways = [...form.querySelectorAll('[data-way]')], fields = [...form.querySelectorAll('[data-field]')];
  const idle = label.textContent;
  const prefix = `${document.title}\n${location.pathname}\n\n`;
  form.elements.details.maxLength = 4000 - prefix.length;
  let pending = false;

  const choose = (way) => {
    ways.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.way === way)));
    fields.forEach((f) => {
      const on = f.dataset.field === way, input = f.querySelector('input');
      f.hidden = !on; input.disabled = !on; input.required = on;
    });
  };
  choose('telegram');
  ways.forEach((b) => b.addEventListener('click', () => { if (!pending) { choose(b.dataset.way); form.querySelector('[data-field]:not([hidden]) input').focus({ preventScroll: true }); } }));

  const wait = (on) => {
    pending = on; button.disabled = on; ways.forEach((b) => { b.disabled = on; });
    label.textContent = on ? form.dataset.sending : idle;
    form.toggleAttribute('aria-busy', on);
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    fields.forEach((f) => { const i = f.querySelector('input'); i.value = i.value.trim(); });
    if (pending || !form.reportValidity()) return;
    const data = new FormData(form);
    data.set('details', (prefix + (data.get('details') || '')).slice(0, 4000));
    status.hidden = true; wait(true);
    try {
      const res = await fetch(form.getAttribute('action'), { method: 'POST', body: data });
      if (!res.ok || (await res.json())?.message !== 'sent') throw new Error('not sent');
      location.assign(form.dataset.successUrl);
    } catch {
      status.textContent = form.dataset.error; status.hidden = false; wait(false);
    }
  });
}
