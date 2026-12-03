import { esc } from '../lib/dom.js';

/** Avatar image, or an initial on the user's accent color when there is no picture. */
export function avatar(p = {}, size = 32) {
  const name = p.display_name || p.handle || '?';
  const style = `width:${size}px;height:${size}px;--acc:${esc(p.accent || '#d8b678')};font-size:${Math.round(size * 0.45)}px`;
  if (p.avatar_url)
    return `<img class="avatar" src="${esc(p.avatar_url)}" alt="" style="${style}" loading="lazy" referrerpolicy="no-referrer">`;
  return `<span class="avatar avatar--ph" style="${style}" aria-hidden="true">${esc(name.trim()[0]?.toUpperCase() || '?')}</span>`;
}
