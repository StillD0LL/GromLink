// News-style list for reading material (documents, guides, files), modelled on the
// original Duet Night Abyss news list: tabs with a sliding ink, then rows of
// type · title · date that tint gold and slide right on hover.
import { html, esc } from '../lib/dom.js';
import { catById, entryTitle, wasUpdated, listEntries } from '../lib/api.js';
import { href } from '../lib/router.js';
import { loading, errorState } from '../lib/ui.js';

const TABS = [
  { key: 'doc,guide,file', label: 'Latest' },
  { key: 'doc', label: 'Documents' },
  { key: 'guide', label: 'Guides' },
  { key: 'file', label: 'Files' },
];
const ROWS = 5;

const row = (e, i) => `<li style="--d:${i * 60}ms"><a class="doclist__row" href="#/e/${e.id}">
    <span class="doclist__type">${esc(catById(e.category).label)}</span>
    <span class="doclist__title">${esc(entryTitle(e))}${wasUpdated(e) ? ' <span class="flag flag--updated">Updated</span>' : ''}</span>
    <time datetime="${esc(e.sort_at || e.created_at)}">${esc(String(e.sort_at || e.created_at).slice(0, 10))}</time>
  </a></li>`;

export function docList() {
  const el = html(`<div class="doclist">
    <div class="doclist__tabs" role="tablist">
      ${TABS.map((t) => `<button type="button" role="tab" data-tab="${t.key}">${t.label}</button>`).join('')}
      <span class="doclist__ink"></span>
    </div>
    <ul class="doclist__list"><li>${loading()}</li></ul>
    <a class="doclist__more" href="#/browse">More <span aria-hidden="true">›</span></a>
  </div>`);
  const list = el.querySelector('.doclist__list');
  const ink = el.querySelector('.doclist__ink');
  const more = el.querySelector('.doclist__more');
  const cache = {};
  let current = '';

  const moveInk = () => {
    const b = el.querySelector('.doclist__tabs .is-active');
    if (!b) return;
    ink.style.transform = `translateX(${b.offsetLeft}px)`;
    ink.style.width = `${b.offsetWidth}px`;
  };

  async function setTab(key) {
    current = key;
    el.querySelectorAll('.doclist__tabs button').forEach((b) => {
      const on = b.dataset.tab === key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on);
    });
    moveInk();
    more.href = href('/browse', { cat: key });
    try {
      cache[key] ??= listEntries({ cat: key, size: ROWS }).then((r) => r.data);
      const rows = await cache[key];
      if (current !== key) return;
      list.innerHTML = rows.length
        ? rows.map(row).join('')
        : `<li class="doclist__empty">Nothing here yet. <a class="link" href="#/submit">Share one →</a></li>`;
    } catch (err) {
      delete cache[key];
      if (current === key) list.innerHTML = `<li>${errorState(err)}</li>`;
    }
  }

  el.querySelector('.doclist__tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b && b.dataset.tab !== current) setTab(b.dataset.tab);
  });
  // The ink needs real sizes: place it once fonts and layout are ready, and on resize.
  const ro = new ResizeObserver(moveInk);
  ro.observe(el);
  document.fonts?.ready.then(moveInk);

  setTab(TABS[0].key);
  return el;
}
