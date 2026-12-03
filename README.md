# Duet Night Abyss–style homepage (local clone)

A Vite + vanilla JS full-page site that mirrors the layout, interactions and content of the official Duet Night Abyss site. It is meant for local or private use only: all art, audio, video and text belong to Pan Studio / Hero Games.

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static build in dist/
```

## Data & media
- `scripts/raw/*.json`: character, weapon, faction, world and English text data extracted from the official site's bundles.
- `node scripts/sync.mjs --videos`: refetches news from the official API, rebuilds `src/data/site.json`, and downloads any missing assets into `public/assets/` (about 490 MB).
- The home background and trailer videos are hosted on `video.yingxiong.com`, which refuses direct downloads. To enable them, drop the files in yourself:
  - `public/assets/video/42145451eb84445fae558d7e76fe43ca.mp4` (home background loop)
  - `public/assets/video/31e3445c95c543b18c37e7ad25ac09cf.mp4` (trailer behind the play button)

  Until those files are there, the home page shows the poster image with a slow zoom, and the play button explains what is missing.

## Structure
- `src/lib/`: pager (wheel/touch/keys + hash routing), BGM player, modal, DOM helpers
- `src/sections/`: home, roles (plates / character detail / protagonist / weapons), feature (coverflow), world (story + faction), news
- `src/styles/`: base + section styles
