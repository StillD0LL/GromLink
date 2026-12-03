// Chip-style tag input. Enter / comma adds a tag, Backspace on empty removes the last one.
import { html, esc } from '../lib/dom.js';

export function tagInput(initial = [], { max = 8 } = {}) {
  let tags = [...initial];
  const el = html(`<div class="taginput"><span class="taginput__chips"></span><input type="text" maxlength="24" placeholder="Add a tag and press Enter" aria-label="Tags"></div>`);
  const chips = el.querySelector('.taginput__chips');
  const input = el.querySelector('input');

  const norm = (t) => t.toLowerCase().trim().replace(/^#/, '').replace(/[^\p{L}\p{N}_\- ]/gu, '').slice(0, 24);
  const draw = () => {
    chips.innerHTML = tags.map((t, i) => `<span class="tag tag--edit">#${esc(t)}<button type="button" data-i="${i}" aria-label="Remove ${esc(t)}">×</button></span>`).join('');
    input.disabled = tags.length >= max;
    input.placeholder = tags.length >= max ? `Max ${max} tags` : 'Add a tag and press Enter';
  };
  const add = (raw) => {
    raw.split(',').map(norm).filter(Boolean).forEach((t) => {
      if (tags.length < max && !tags.includes(t)) tags.push(t);
    });
    input.value = '';
    draw();
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(input.value); }
    else if (e.key === 'Backspace' && !input.value && tags.length) { tags.pop(); draw(); }
  });
  input.addEventListener('blur', () => input.value && add(input.value));
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) { tags.splice(+b.dataset.i, 1); draw(); }
  });
  el.addEventListener('click', (e) => e.target === el && input.focus());
  draw();

  return {
    el,
    get value() { if (input.value) add(input.value); return [...tags]; },
    set value(v) { tags = [...v].slice(0, max); draw(); },
  };
}
