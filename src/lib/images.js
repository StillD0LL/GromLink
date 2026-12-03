// Image helpers. Entries store plain image URLs; the site displays them as WebP through
// wsrv.nl (a free, open-source image proxy) and downloads them in their original format.

export const MAX_IMAGES = 20;
const PROXY = 'https://wsrv.nl/';

/** WebP version of an image URL, resized to fit `w` px wide (never enlarged). Animated GIFs stay animated. */
export function webp(url, w = 1600) {
  return `${PROXY}?url=${encodeURIComponent(url)}&output=webp&n=-1&w=${w}&we&q=85`;
}

/** If the WebP proxy can't fetch an image, fall back to the original URL. Use as onerror on <img>. */
export function webpFallback(img) {
  const failed = img.getAttribute('src');
  if (img._failedSrc === failed) return; // already handled this failure (two listeners can fire)
  img._failedSrc = failed;
  const orig = img.dataset.src;
  if (orig && img.src !== orig) img.src = orig;
  else {
    // Neither the proxy nor the original host will serve it here (usually hotlink protection).
    img.classList.add('is-broken');
    img.parentElement?.classList.add('img-blocked');
  }
}

export const isHttpUrl = (s) => /^https?:\/\/[^\s]+$/i.test(String(s).trim()) && String(s).trim().length <= 1000;

/**
 * Pull image URLs out of a drag-and-drop or paste.
 * Returns { urls, localFiles } where localFiles counts files dropped from the computer (they have no URL).
 */
export function urlsFromTransfer(dt) {
  const urls = [];
  const add = (u) => {
    u = (u || '').trim();
    if (isHttpUrl(u) && !urls.includes(u)) urls.push(u);
  };
  // Dragging an <img> from a web page gives its HTML; prefer the image src over a surrounding link.
  const htmlStr = dt.getData('text/html');
  if (htmlStr) {
    const doc = new DOMParser().parseFromString(htmlStr, 'text/html');
    doc.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src');
      try { add(new URL(src, img.baseURI).href); } catch {}
      // prefer the largest srcset candidate when present
      const set = img.getAttribute('srcset');
      if (set) {
        const best = set.split(',').map((s) => s.trim().split(/\s+/)).sort((a, b) => parseFloat(b[1] || 0) - parseFloat(a[1] || 0))[0];
        if (best?.[0] && !src) add(best[0]);
      }
    });
  }
  if (!urls.length) {
    dt.getData('text/uri-list').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).forEach(add);
  }
  if (!urls.length) dt.getData('text/plain').split(/\s+/).forEach(add);
  const localFiles = [...(dt.files || [])].length;
  return { urls, localFiles: urls.length ? 0 : localFiles };
}

const EXT = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif',
  'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/tiff': 'tiff', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico',
};

function fileNameFor(url, type) {
  let base = 'image';
  try {
    base = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'image').replace(/[\\/:*?"<>|]+/g, '_') || 'image';
  } catch {}
  const ext = EXT[type];
  if (!ext) return base;
  const stem = base.replace(/\.[a-z0-9]{2,5}$/i, '');
  const cur = (base.match(/\.([a-z0-9]{2,5})$/i) || [])[1]?.toLowerCase();
  const same = cur === ext || (ext === 'jpg' && cur === 'jpeg') || (ext === 'tiff' && cur === 'tif');
  return same ? base : `${stem}.${ext}`;
}

/**
 * Download an image in its original file format.
 * 1) the original file straight from its host (exact bytes) when the host allows it,
 * 2) otherwise the same format through the proxy (no format conversion),
 * 3) otherwise open the original in a new tab so the user can save it there.
 * Returns 'original' | 'proxy' | 'opened'.
 */
export async function downloadOriginal(url) {
  const tryFetch = async (u) => {
    const r = await fetch(u, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(r.status);
    const blob = await r.blob();
    if (!blob.type.startsWith('image/')) throw new Error('not an image');
    return blob;
  };
  let blob, how;
  try {
    blob = await tryFetch(url);
    how = 'original';
  } catch {
    try {
      blob = await tryFetch(`${PROXY}?url=${encodeURIComponent(url)}&n=-1`);
      how = 'proxy';
    } catch {
      window.open(url, '_blank', 'noopener');
      return 'opened';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileNameFor(url, blob.type);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return how;
}
