// Create or edit an entry.
import { html, esc } from '../lib/dom.js';
import { CATEGORIES, getEntry, getFeedSource, saveEntry, githubRepo, parseGithub } from '../lib/api.js';
import { configured } from '../lib/supabase.js';
import { auth, requireAuth } from '../lib/auth.js';
import { go } from '../lib/router.js';
import { markdown } from '../lib/markdown.js';
import { tagInput } from '../components/tagInput.js';
import { imagePicker } from '../components/imagePicker.js';
import { toast, errMsg, loading, emptyState } from '../lib/ui.js';

// ISO time → value for <input type="datetime-local"> (local time), and back.
const localInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);

export async function submitPage(root, { params }) {
  if (!configured) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('The database is not connected yet. See SETUP.md.')}</div>`);
  if (!requireAuth()) return;

  let entry = { title: '', url: '', description: '', category: 'link', tags: [], images: [] };
  if (params.id) {
    root.innerHTML = `<div class="wrap page-pad">${loading()}</div>`;
    const e = await getEntry(params.id).catch(() => null);
    if (!e) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('Entry not found.')}</div>`);
    if (e.author_id !== auth.user.id) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('You can only edit your own entries.')}</div>`);
    entry = e;
    // a feed's address is kept privately (only its author and admins can read it)
    if (e.category === 'feed') entry = { ...e, url: await getFeedSource(e.id).catch(() => '') };
  }
  const editing = Boolean(params.id);
  const wasPoll = entry.category === 'poll';
  const locked = wasPoll && entry.poll_voters > 0; // answers can't change once people voted

  const el = html(`<div class="wrap wrap--narrow page-pad submit">
    <header class="page-head">
      <h1 class="page-title">${editing ? 'Edit entry' : 'Share an entry'}</h1>
      <p class="muted">${editing ? 'Update your entry.' : 'Post a link to something useful (a site, a download, a repo, a guide or a tool) or share images.'}</p>
    </header>
    <form class="form panel" novalidate>
      <fieldset class="field">
        <legend class="field__label">Type</legend>
        <div class="cat-pick">
          ${CATEGORIES.map((c) => `
            <label class="cat-opt"><input type="radio" name="category" value="${c.id}" ${entry.category === c.id ? 'checked' : ''}>
              <span><b>${c.icon} ${c.label}</b><small>${c.hint}</small></span></label>`).join('')}
        </div>
      </fieldset>

      <div class="field" data-poll hidden>
        <span class="field__label">Answers <em>*</em> <small class="muted">(2 to 10)</small></span>
        ${locked ? '<small class="field__hint">People have already voted, so the answers can’t be changed. You can still change the question, description and end time.</small>' : ''}
        <div class="pollopts"></div>
        <div class="pollopts__more">
          <button type="button" class="btn btn--ghost btn--sm" data-add-opt ${locked ? 'disabled' : ''}>+ Add answer</button>
          <label class="check"><input type="checkbox" name="poll_multi" ${entry.poll_multi ? 'checked' : ''} ${locked ? 'disabled' : ''}> Allow choosing several answers</label>
          <label class="check">Ends <input class="input input--sm" type="datetime-local" name="poll_closes_at" value="${localInput(entry.poll_closes_at)}"></label>
        </div>
        <small class="field__hint">Leave “Ends” empty to keep the poll open. Votes are private; everyone sees the totals.</small>
      </div>

      <label class="field">
        <span class="field__label">Link <em data-url-req>*</em> <small class="muted" data-url-opt hidden></small></span>
        <div class="field__row">
          <input class="input" name="url" type="url" maxlength="1000" placeholder="https://…" value="${esc(entry.url)}">
          <button type="button" class="btn btn--ghost" data-gh hidden>Fill from GitHub</button>
        </div>
        <small class="field__hint" data-url-hint>Files must be hosted elsewhere (Google Drive, Mega, GitHub Releases, Nexus…). Paste the page or download link.</small>
      </label>

      <div class="field">
        <span class="field__label">Images <small class="muted">(optional, several images become a gallery)</small></span>
        <div data-images></div>
        <label class="check imgpick__spoiler"><input type="checkbox" name="spoiler" ${entry.spoiler ? 'checked' : ''}>
          Spoiler or sensitive: blur the pictures until someone clicks them</label>
      </div>

      <label class="field">
        <span class="field__label"><span data-title-word>Title</span> <em data-title-req>*</em><small class="muted" data-title-opt hidden>(optional for images)</small></span>
        <input class="input" name="title" required minlength="3" maxlength="120" value="${esc(entry.title)}">
      </label>

      <div class="field">
        <div class="field__label field__label--tabs">Description
          <span class="mini-tabs"><button type="button" class="is-on" data-tab="write">Write</button><button type="button" data-tab="preview">Preview</button></span>
        </div>
        <textarea class="input" name="description" rows="9" maxlength="8000" placeholder="What is it, why is it useful, how to use it… Markdown supported: **bold**, *italic*, [links](https://…), lists, \`code\`, # headings">${esc(entry.description)}</textarea>
        <div class="md md--preview panel" hidden></div>
        <small class="field__hint"><span data-len>0</span>/8000</small>
      </div>

      <div class="field">
        <span class="field__label">Tags <small class="muted">(up to 8)</small></span>
        <div data-tags></div>
      </div>

      <p class="form__err" role="alert" hidden></p>
      <div class="form__actions">
        <a class="btn btn--ghost" href="${editing ? `#/e/${entry.id}` : '#/'}">Cancel</a>
        <button class="btn-gold" type="submit">${editing ? 'Save changes' : 'Publish entry'}</button>
      </div>
    </form>
  </div>`);
  root.innerHTML = '';
  root.append(el);

  const form = el.querySelector('form');
  const tags = tagInput(entry.tags);
  el.querySelector('[data-tags]').append(tags.el);
  const pics = imagePicker(entry.images || [], entry.image_captions || []);
  el.querySelector('[data-images]').append(pics.el);
  // Documents and guides can be written in the description alone; others need a link or images.
  const TEXT_ONLY = ['doc', 'guide'];
  const syncUrlReq = () => {
    const feed = form.category.value === 'feed';
    const has = pics.value.length > 0 && !feed; // a feed always needs its address
    const poll = form.category.value === 'poll';
    el.querySelector('[data-url-hint]').textContent = feed
      ? 'Paste the feed’s address (RSS, Atom or JSON Feed). A site’s home page works too if it advertises a feed. Its newest posts are read every hour; pictures show from their own addresses. The address is kept private: only you and admins can see it, so a feed link with a password or key stays safe.'
      : 'Files must be hosted elsewhere (Google Drive, Mega, GitHub Releases, Nexus…). Paste the page or download link.';
    const textOnly = TEXT_ONLY.includes(form.category.value);
    el.querySelector('[data-url-req]').hidden = has || textOnly || poll;
    const opt = el.querySelector('[data-url-opt]');
    opt.hidden = !(has || textOnly || poll);
    opt.textContent = poll ? '(optional)' : textOnly ? '(optional: you can write it all in the description)' : '(optional when you add images)';
    el.querySelector('[data-poll]').hidden = !poll;
    el.querySelector('[data-title-word]').textContent = poll ? 'Question' : 'Title';
    // a post that is only pictures: switch the type from the default "Website" to "Images"
    if (has && !form.url.value.trim() && form.category.value === 'link') form.querySelector('input[value="image"]').checked = true;
  };
  // Image entries don't need a title.
  const syncTitleReq = () => {
    const opt = form.category.value === 'image';
    form.title.required = !opt;
    form.title.placeholder = opt ? 'Leave empty to post without a title' : '';
    el.querySelector('[data-title-req]').hidden = opt;
    el.querySelector('[data-title-opt]').hidden = !opt;
  };
  // ---- poll answers
  const optsBox = el.querySelector('.pollopts');
  const optRow = (v = '') => `<div class="pollopts__row"><span class="pollopts__n"></span>
    <input class="input" name="poll_opt" maxlength="100" placeholder="Answer" value="${esc(v)}" ${locked ? 'disabled' : ''}>
    ${locked ? '' : '<button type="button" class="link link--danger" data-del-opt aria-label="Remove answer">✕</button>'}</div>`;
  const numberOpts = () => {
    const rows = [...optsBox.children];
    rows.forEach((r, i) => (r.querySelector('.pollopts__n').textContent = `${i + 1}.`));
    el.querySelector('[data-add-opt]').disabled = locked || rows.length >= 10;
    rows.forEach((r) => r.querySelector('[data-del-opt]')?.toggleAttribute('hidden', rows.length <= 2));
  };
  optsBox.innerHTML = (entry.poll_options?.length ? entry.poll_options : ['', '']).map(optRow).join('');
  numberOpts();
  el.querySelector('[data-add-opt]').addEventListener('click', () => {
    optsBox.insertAdjacentHTML('beforeend', optRow());
    numberOpts();
    optsBox.lastElementChild.querySelector('input').focus();
  });
  optsBox.addEventListener('click', (ev) => {
    if (!ev.target.closest('[data-del-opt]')) return;
    ev.target.closest('.pollopts__row').remove();
    numberOpts();
  });
  const pollAnswers = () => [...optsBox.querySelectorAll('input')].map((i) => i.value.trim()).filter(Boolean);

  pics.el.addEventListener('change', () => (syncUrlReq(), syncTitleReq()));
  form.addEventListener('change', (e) => e.target.name === 'category' && (syncTitleReq(), syncUrlReq()));
  syncUrlReq();
  syncTitleReq();

  // Dropping an image anywhere on this page adds it (instead of the browser opening it).
  const onDragOver = (e) => e.preventDefault();
  const onDrop = (e) => {
    e.preventDefault();
    if (e.target.closest?.('input, textarea')) return;
    pics.fromTransfer(e.dataTransfer);
    pics.flash();
  };
  addEventListener('dragover', onDragOver);
  addEventListener('drop', onDrop);
  const ghBtn = el.querySelector('[data-gh]');
  const errBox = el.querySelector('.form__err');
  const desc = form.description;
  const preview = el.querySelector('.md--preview');
  const len = el.querySelector('[data-len]');

  const syncGh = () => (ghBtn.hidden = !parseGithub(form.url.value));
  form.url.addEventListener('input', syncGh);
  syncGh();

  ghBtn.addEventListener('click', async () => {
    ghBtn.disabled = true;
    ghBtn.textContent = 'Fetching…';
    try {
      const g = await githubRepo(form.url.value);
      if (!g) throw new Error('Repository not found (or GitHub rate limit reached).');
      if (!form.title.value.trim()) form.title.value = g.name.split('/')[1];
      if (!desc.value.trim() && g.description) desc.value = g.description;
      if (g.topics.length) tags.value = [...new Set([...tags.value, ...g.topics])];
      form.querySelector('input[value="repo"]').checked = true;
      len.textContent = desc.value.length;
      toast('Filled from GitHub');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      ghBtn.disabled = false;
      ghBtn.textContent = 'Fill from GitHub';
    }
  });

  desc.addEventListener('input', () => (len.textContent = desc.value.length));
  len.textContent = desc.value.length;
  el.querySelector('.mini-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    const pv = b.dataset.tab === 'preview';
    el.querySelectorAll('.mini-tabs button').forEach((x) => x.classList.toggle('is-on', x === b));
    desc.hidden = pv;
    preview.hidden = !pv;
    if (pv) preview.innerHTML = markdown(desc.value) || '<p class="muted">Nothing to preview.</p>';
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.hidden = true;
    const data = {
      category: form.category.value,
      url: form.url.value.trim(),
      title: form.title.value.trim(),
      description: desc.value,
      tags: tags.value,
      images: pics.value,
      captions: pics.captions,
      hadCaptions: (entry.image_captions || []).some(Boolean),
      spoiler: form.spoiler.checked,
      wasSpoiler: !!entry.spoiler,
      wasPoll,
    };
    const problems = [];
    if (data.category === 'poll') {
      data.poll_options = locked ? entry.poll_options : pollAnswers();
      data.poll_multi = locked ? entry.poll_multi : form.poll_multi.checked;
      const sameEnd = editing && form.poll_closes_at.value === localInput(entry.poll_closes_at);
      data.poll_closes_at = sameEnd ? entry.poll_closes_at : fromLocalInput(form.poll_closes_at.value);
      const lower = data.poll_options.map((o) => o.toLowerCase());
      if (data.poll_options.length < 2) problems.push('A poll needs at least 2 answers.');
      else if (data.poll_options.length > 10) problems.push('A poll can have at most 10 answers.');
      else if (new Set(lower).size !== lower.length) problems.push('Two answers are the same.');
      if (data.poll_closes_at && new Date(data.poll_closes_at) <= new Date() && !sameEnd)
        problems.push('The end time is in the past. Leave it empty to keep the poll open.');
    } else if (locked) {
      problems.push('People have voted on this poll, so it has to stay a poll.');
    }
    if (data.category === 'poll') {
      if (data.url && !/^https?:\/\/\S+\.\S+/i.test(data.url)) problems.push('Enter a full link starting with http:// or https://');
    } else if (data.category === 'feed') {
      if (!/^https?:\/\/\S+\.\S+/i.test(data.url)) problems.push('Enter the feed’s full address, starting with http:// or https://');
    } else if (!data.url && !data.images.length) {
      if (!TEXT_ONLY.includes(data.category)) problems.push('Add a link, at least one image, or both.');
      else if (!data.description.trim()) problems.push('Write the content in the description, or add a link or images.');
    }
    else if (data.url && !/^https?:\/\/\S+\.\S+/i.test(data.url)) problems.push('Enter a full link starting with http:// or https://');
    if (data.category !== 'image' && data.title.length < 3) problems.push('The title needs at least 3 characters.');
    else if (data.title && data.title.length < 3 && data.category === 'image') problems.push('Leave the title empty or use at least 3 characters.');
    if (problems.length) {
      errBox.textContent = problems.join(' ');
      errBox.hidden = false;
      return;
    }
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      const saved = await saveEntry(data, editing ? entry.id : null);
      toast(editing ? 'Entry updated' : 'Entry published');
      go(`/e/${saved.id}`);
    } catch (err) {
      errBox.textContent = errMsg(err);
      errBox.hidden = false;
      btn.disabled = false;
    }
  });

  return () => {
    removeEventListener('dragover', onDragOver);
    removeEventListener('drop', onDrop);
  };
}
