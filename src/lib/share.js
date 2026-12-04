// Share links for entries. They point at /e/<id>/, a small page the deploy workflow writes
// for each entry with its title and image (so Discord, X, etc. show a preview) that then
// opens the entry in the app. Entries newer than the last build still work: 404.html
// forwards them to the app too.
import { BASE } from './dom.js';

export const shareUrl = (id) => `${location.origin}${BASE}e/${id}/`;

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // older browsers / insecure context
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** "Post to…" targets. */
export function shareTargets(url, title) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  return [
    { id: 'x', label: 'X / Twitter', href: `https://twitter.com/intent/tweet?url=${u}&text=${t}` },
    { id: 'bsky', label: 'Bluesky', href: `https://bsky.app/intent/compose?text=${encodeURIComponent(`${title} ${url}`)}` },
    { id: 'reddit', label: 'Reddit', href: `https://www.reddit.com/submit?url=${u}&title=${t}` },
  ];
}
