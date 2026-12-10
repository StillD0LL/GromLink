# Abyss Archive

A community site, themed with Duet Night Abyss art, where people share **links, files, GitHub repositories, guides and tools**, and run **polls**.

- Browse, search and filter entries by type and tag; sort by newest, most liked, most discussed or recently updated.
- Share images by link (paste or drag them in from other web pages), with an optional caption per image and a spoiler / sensitive blur. Cards show a mosaic for sets and tall art uncropped. Image entries put the picture first, with its size, type and source; sets show as a justified grid. The full-screen viewer has swipe, arrow keys, pinch / wheel / double-click zoom and links to a single image (`?i=3`). Images display as right-sized WebP through the free [wsrv.nl](https://wsrv.nl) proxy, and the Download button saves the original file format.
- Sign in with **Google (Gmail)**, **Discord** or an emailed sign-in link to post entries, like, comment and bookmark.
- Fully customizable profiles: display name, handle, bio (Markdown), avatar and banner (game art or any image link; nothing is uploaded), accent color, light/dark theme, social links and a pinned entry.
- Every profile has a **Contributions** tab listing all of that user's entries, plus Collections, Liked, Bookmarks (private) and About tabs.
- Follow people and switch the home feed to **Following**; build public **collections** (named lists of entries).
- Comment replies and **@mentions**, with a notifications bell for replies, mentions, likes, new comments and followers.
- Polls: 2 to 10 answers, one or several choices, an optional end time. Votes are private and can be changed until the poll ends; cards show the leading answers.
- GitHub repository entries mirror the repo: stars, forks, issues, language, license, topics and last update, plus the latest 5 releases with notes and download files. The data is refreshed hourly by the deploy job, so visitors don't run into GitHub's rate limit.
- Copy-link and share buttons; share links get proper previews (title, image) in Discord, X and Reddit.
- Long documents and guides get a table of contents from their headings. Authors can **mark an entry as updated** with a version note; it moves back up the lists with an *Updated* label.
- An hourly link check flags entries whose link or images stopped loading.
- Website entries show a preview card built from the site's own preview tags (title, description, image, theme colour), a status strip (online or unreachable, HTTPS, where redirects end up), a row of other entries from the same site, and the site's preview image on cards without pictures of their own.
- Feed entries follow an RSS, Atom or JSON feed (or a site that advertises one): the hourly job reads it and the entry page lists the newest posts with their pictures, which load straight from the feed's own image addresses (the site never stores them). Cards show the newest post's picture and a "New post" label. A feed's address and source are private (only its author and admins see them), so feed links with a password or key aren't exposed.
- File entries name their host on the download button ("⇣ Download from Mega" for Google Drive, Mega, MediaFire, Dropbox, OneDrive, Nexus Mods, itch.io and GitHub releases) with a short tip for that site, show the last link check right under the button, and for GitHub release files show the file name, size and download count from the hourly snapshot.
- Admin tools: feature entries on the home page, hide or delete any entry or comment. Daily posting limits are enforced in the database.

Static Vite + vanilla JS site on GitHub Pages; data and sign-in on a free [Supabase](https://supabase.com) project. **Start with [SETUP.md](SETUP.md).**

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static build in dist/
```

## Structure
- `src/lib/`: Supabase client, auth/session, hash router, data API, Markdown renderer, UI helpers, music player, modal
- `src/pages/`: home, browse, entry, submit/edit, profile, settings, login
- `src/components/`: entry card + grid, comments, tag input, avatar
- `src/styles/`: base (fonts, tokens, loader, modal) and app styles
- `supabase/schema.sql`: tables, Row Level Security, triggers, daily limits (no file storage is used)
- `scripts/prerender.mjs`: deploy step for share previews and the link check

Game art, fonts and music in `public/assets/` belong to Pan Studio / Hero Games. This is a fan project, not affiliated with them.
