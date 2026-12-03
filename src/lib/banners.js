// Banner presets from the bundled game art. Stored in profiles.banner_url as "preset:<asset path>"
// so they resolve correctly under any base path (dev "/" or GitHub Pages "/GromLink/").
import { A } from './dom.js';

export const BANNERS = [
  'imgs/home/pc/bg.webp',
  'imgs/worldview/pc/bg.jpg',
  'imgs/worldview/1-3-1.webp',
  'imgs/worldview/1-3-2.webp',
  'imgs/worldview/1-3-3.webp',
  'imgs/worldview/1-3-4.webp',
  'imgs/worldview/1-3-8.webp',
];

export const DEFAULT_BANNER = BANNERS[0];

export function bannerSrc(v) {
  if (!v) return A(DEFAULT_BANNER);
  if (v.startsWith('preset:')) return A(v.slice(7));
  return v;
}

export const ACCENTS = ['#d8b678', '#e06c75', '#c678dd', '#61afef', '#56b6c2', '#98c379', '#e5c07b', '#f0f0f0'];
