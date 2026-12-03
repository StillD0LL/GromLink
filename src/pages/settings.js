// Profile customization.
import { html, esc, A } from '../lib/dom.js';
import { updateProfile, uploadImage, handleTaken, listEntries, entryTitle } from '../lib/api.js';
import { configured } from '../lib/supabase.js';
import { auth, requireAuth, refreshProfile, signOut } from '../lib/auth.js';
import { go } from '../lib/router.js';
import { BANNERS, ACCENTS, bannerSrc } from '../lib/banners.js';
import { avatar } from '../components/avatar.js';
import { toast, errMsg, emptyState } from '../lib/ui.js';

const MAX_IMG = 2 * 1024 * 1024;

export async function settingsPage(root) {
  if (!configured) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('The database is not connected yet. See SETUP.md.')}</div>`);
  if (!requireAuth()) return;
  if (!auth.profile) await refreshProfile();
  const p = auth.profile;
  if (!p) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('Your profile is still being created. Reload the page in a moment.')}</div>`);

  // working copy
  const s = {
    display_name: p.display_name,
    handle: p.handle,
    bio: p.bio,
    avatar_url: p.avatar_url,
    banner_url: p.banner_url,
    accent: p.accent,
    theme: p.theme,
    links: Array.isArray(p.links) ? p.links.map((l) => ({ label: l.label || '', url: l.url || '' })) : [],
    pinned_entry: p.pinned_entry,
  };
  const googleAvatar = auth.user.user_metadata?.avatar_url || '';

  const el = html(`<div class="wrap wrap--narrow page-pad settings">
    <header class="page-head">
      <h1 class="page-title">Customize profile</h1>
      <p class="muted">Signed in as ${esc(auth.user.email || '')}. <a class="link" href="#/u/${esc(p.handle)}">View your profile →</a></p>
    </header>

    <div class="preview-card panel" data-preview></div>

    <form class="form panel" novalidate>
      <h2 class="sec-title sec-title--sm">Identity</h2>
      <label class="field"><span class="field__label">Display name</span>
        <input class="input" name="display_name" maxlength="40" value="${esc(s.display_name)}"></label>
      <label class="field"><span class="field__label">Handle</span>
        <div class="field__row field__row--prefix"><span class="prefix">@</span><input class="input" name="handle" maxlength="24" value="${esc(s.handle)}" autocomplete="off" spellcheck="false"></div>
        <small class="field__hint" data-handle-hint>3–24 characters: lowercase letters, numbers, underscore. Your profile URL is #/u/<b>${esc(s.handle)}</b></small></label>
      <label class="field"><span class="field__label">Bio <small class="muted">(Markdown)</small></span>
        <textarea class="input" name="bio" rows="5" maxlength="600">${esc(s.bio)}</textarea>
        <small class="field__hint"><span data-bio-len>${s.bio.length}</span>/600</small></label>

      <h2 class="sec-title sec-title--sm">Pictures</h2>
      <div class="field">
        <span class="field__label">Avatar</span>
        <div class="avatar-edit">
          <span data-av></span>
          <div class="avatar-edit__btns">
            <label class="btn btn--ghost btn--sm">Upload image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden data-up="avatar"></label>
            ${googleAvatar ? `<button type="button" class="btn btn--ghost btn--sm" data-av-google>Use Google picture</button>` : ''}
            <button type="button" class="btn btn--ghost btn--sm" data-av-clear>Remove</button>
          </div>
        </div>
        <small class="field__hint">PNG, JPG, WEBP or GIF, up to 2 MB.</small>
      </div>
      <div class="field">
        <span class="field__label">Banner</span>
        <div class="banner-pick">
          ${BANNERS.map((b) => `<button type="button" class="banner-opt" data-banner="preset:${b}" style="background-image:url('${A(b)}')" aria-label="Preset banner"></button>`).join('')}
          <label class="banner-opt banner-opt--up">＋ Upload<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden data-up="banner"></label>
        </div>
        <small class="field__hint">Pick game art or upload your own (wide images work best, up to 2 MB).</small>
      </div>

      <h2 class="sec-title sec-title--sm">Style</h2>
      <div class="field">
        <span class="field__label">Accent color</span>
        <div class="swatches">
          ${ACCENTS.map((c) => `<button type="button" class="swatch" data-accent="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}
          <label class="swatch swatch--custom" title="Custom color"><input type="color" data-accent-custom value="${esc(s.accent)}"></label>
        </div>
      </div>
      <div class="field">
        <span class="field__label">Profile theme</span>
        <div class="seg">
          <label><input type="radio" name="theme" value="dark" ${s.theme === 'dark' ? 'checked' : ''}><span>Dark</span></label>
          <label><input type="radio" name="theme" value="light" ${s.theme === 'light' ? 'checked' : ''}><span>Light</span></label>
        </div>
      </div>

      <h2 class="sec-title sec-title--sm">Links</h2>
      <div class="links-edit" data-links></div>
      <button type="button" class="btn btn--ghost btn--sm" data-add-link>+ Add link</button>

      <h2 class="sec-title sec-title--sm">Pinned entry</h2>
      <label class="field"><span class="field__label">Show one of your entries at the top of your profile</span>
        <select class="input" name="pinned_entry"><option value="">None</option></select></label>

      <p class="form__err" role="alert" hidden></p>
      <div class="form__actions">
        <button type="button" class="btn btn--ghost" data-signout>Sign out</button>
        <button class="btn-gold" type="submit">Save profile</button>
      </div>
    </form>
  </div>`);
  root.innerHTML = '';
  root.append(el);

  const form = el.querySelector('form');
  const errBox = el.querySelector('.form__err');

  function drawPreview() {
    el.querySelector('[data-preview]').innerHTML = `
      <div class="preview-card__banner" style="background-image:url('${esc(bannerSrc(s.banner_url))}')"></div>
      <div class="preview-card__body profile--${s.theme}" style="--acc:${esc(s.accent)}">
        ${avatar({ ...s }, 72)}
        <div><b>${esc(s.display_name || s.handle)}</b><div class="muted">@${esc(s.handle)}</div></div>
      </div>`;
    el.querySelector('[data-av]').innerHTML = avatar({ ...s }, 64);
    el.querySelectorAll('.banner-opt[data-banner]').forEach((b) => b.classList.toggle('is-on', b.dataset.banner === s.banner_url));
    el.querySelectorAll('.swatch[data-accent]').forEach((b) => b.classList.toggle('is-on', b.dataset.accent.toLowerCase() === s.accent.toLowerCase()));
  }

  function drawLinks() {
    el.querySelector('[data-links]').innerHTML = s.links.length
      ? s.links.map((l, i) => `<div class="link-row" data-i="${i}">
          <input class="input" data-k="label" placeholder="Label (e.g. YouTube)" maxlength="40" value="${esc(l.label)}">
          <input class="input" data-k="url" type="url" placeholder="https://…" maxlength="300" value="${esc(l.url)}">
          <button type="button" class="btn btn--ghost btn--sm" data-rm aria-label="Remove link">×</button></div>`).join('')
      : '<p class="muted">No links yet.</p>';
    el.querySelector('[data-add-link]').hidden = s.links.length >= 8;
  }

  // ---- inputs ----
  form.display_name.addEventListener('input', (e) => ((s.display_name = e.target.value), drawPreview()));
  form.bio.addEventListener('input', (e) => {
    s.bio = e.target.value;
    el.querySelector('[data-bio-len]').textContent = s.bio.length;
  });
  let handleTimer;
  form.handle.addEventListener('input', (e) => {
    s.handle = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '');
    e.target.value = s.handle;
    drawPreview();
    const hint = el.querySelector('[data-handle-hint]');
    clearTimeout(handleTimer);
    if (!/^[a-z0-9_]{3,24}$/.test(s.handle)) {
      hint.innerHTML = '<span class="bad">3–24 characters: lowercase letters, numbers, underscore.</span>';
      return;
    }
    handleTimer = setTimeout(async () => {
      const taken = s.handle !== p.handle && (await handleTaken(s.handle));
      hint.innerHTML = taken
        ? `<span class="bad">@${esc(s.handle)} is taken.</span>`
        : `<span class="good">Profile URL: #/u/<b>${esc(s.handle)}</b></span>`;
    }, 350);
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'theme') (s.theme = e.target.value), drawPreview();
    if (e.target.name === 'pinned_entry') s.pinned_entry = e.target.value || null;
  });

  el.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-banner]')) (s.banner_url = t.closest('[data-banner]').dataset.banner), drawPreview();
    else if (t.closest('[data-accent]')) {
      s.accent = t.closest('[data-accent]').dataset.accent;
      el.querySelector('[data-accent-custom]').value = s.accent;
      drawPreview();
    } else if (t.closest('[data-av-google]')) (s.avatar_url = googleAvatar), drawPreview();
    else if (t.closest('[data-av-clear]')) (s.avatar_url = ''), drawPreview();
    else if (t.closest('[data-add-link]')) {
      s.links.push({ label: '', url: '' });
      drawLinks();
    } else if (t.closest('[data-rm]')) {
      s.links.splice(+t.closest('[data-i]').dataset.i, 1);
      drawLinks();
    } else if (t.closest('[data-signout]')) signOut();
  });
  el.querySelector('[data-accent-custom]').addEventListener('input', (e) => ((s.accent = e.target.value), drawPreview()));
  el.querySelector('[data-links]').addEventListener('input', (e) => {
    const row = e.target.closest('[data-i]');
    if (row) s.links[+row.dataset.i][e.target.dataset.k] = e.target.value;
  });

  el.querySelectorAll('input[type="file"][data-up]').forEach((inp) =>
    inp.addEventListener('change', async () => {
      const file = inp.files[0];
      inp.value = '';
      if (!file) return;
      if (file.size > MAX_IMG) return toast('That image is over 2 MB.', 'error');
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return toast('Use a PNG, JPG, WEBP or GIF image.', 'error');
      toast('Uploading…');
      try {
        const url = await uploadImage(file, inp.dataset.up);
        if (inp.dataset.up === 'avatar') s.avatar_url = url;
        else s.banner_url = url;
        drawPreview();
        toast('Uploaded. Save to keep it.');
      } catch (err) {
        toast(errMsg(err), 'error');
      }
    }),
  );

  // pinned entry options
  listEntries({ author: p.id, size: 100 })
    .then(({ data }) => {
      form.pinned_entry.insertAdjacentHTML(
        'beforeend',
        data.map((e) => `<option value="${e.id}" ${e.id === s.pinned_entry ? 'selected' : ''}>${esc(entryTitle(e))}</option>`).join(''),
      );
    })
    .catch(() => {});

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.hidden = true;
    const links = s.links
      .map((l) => ({ label: l.label.trim().slice(0, 40), url: l.url.trim() }))
      .filter((l) => l.url);
    const bad = links.find((l) => !/^https?:\/\/\S+\.\S+/i.test(l.url));
    const problems = [];
    if (!/^[a-z0-9_]{3,24}$/.test(s.handle)) problems.push('The handle needs 3–24 lowercase letters, numbers or underscores.');
    if (bad) problems.push(`“${bad.url}” is not a full link (start with https://).`);
    if (problems.length) {
      errBox.textContent = problems.join(' ');
      errBox.hidden = false;
      return;
    }
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      if (s.handle !== p.handle && (await handleTaken(s.handle))) throw new Error(`@${s.handle} is taken.`);
      await updateProfile({
        display_name: s.display_name.trim(),
        handle: s.handle,
        bio: s.bio.trim(),
        avatar_url: s.avatar_url,
        banner_url: s.banner_url,
        accent: s.accent,
        theme: s.theme,
        links,
        pinned_entry: s.pinned_entry || null,
      });
      await refreshProfile();
      toast('Profile saved');
      go(`/u/${s.handle}`);
    } catch (err) {
      errBox.textContent = err.code === '23505' ? `@${s.handle} is taken.` : errMsg(err);
      errBox.hidden = false;
      btn.disabled = false;
    }
  });

  drawPreview();
  drawLinks();
}
