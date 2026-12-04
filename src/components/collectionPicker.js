// "Add to collection" dialog: tick the collections an entry belongs to, or make a new one.
import { html, esc } from '../lib/dom.js';
import { myCollectionsFor, setInCollection, saveCollection } from '../lib/api.js';
import { openModal } from '../lib/modal.js';
import { toast, errMsg, loading } from '../lib/ui.js';

export function openCollectionPicker(entryId) {
  const box = html(`<div class="dialog cpick">
    <h3 class="sec-title sec-title--sm">Add to collection</h3>
    <p class="muted">Collections are public lists on your profile, like “Beginner guides” or “Best tools”.</p>
    <ul class="cpick__list">${loading()}</ul>
    <form class="cpick__new">
      <input class="input" name="title" maxlength="80" placeholder="New collection name" required>
      <button class="btn btn--gold btn--sm">Create</button>
    </form>
    <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-done>Done</button></div>
  </div>`);
  const list = box.querySelector('.cpick__list');
  const m = openModal({ content: box });

  const draw = (cols) => {
    list.innerHTML = cols.length
      ? cols.map((c) => `<li><label class="check"><input type="checkbox" data-cid="${c.id}" ${c.has ? 'checked' : ''}> <span>${esc(c.title)}</span></label>
          <a class="link muted" href="#/c/${c.id}">view</a></li>`).join('')
      : '<li class="muted">You have no collections yet. Create one below.</li>';
  };
  const load = () => myCollectionsFor(entryId).then(draw).catch((e) => (list.innerHTML = `<li class="state state--error">${esc(errMsg(e))}</li>`));

  list.addEventListener('change', async (e) => {
    const cb = e.target.closest('[data-cid]');
    if (!cb) return;
    cb.disabled = true;
    try {
      await setInCollection(cb.dataset.cid, entryId, cb.checked);
      toast(cb.checked ? 'Added to the collection' : 'Removed from the collection');
    } catch (err) {
      cb.checked = !cb.checked;
      toast(errMsg(err), 'error');
    } finally {
      cb.disabled = false;
    }
  });
  box.querySelector('.cpick__new').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = e.target.title;
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      const { id } = await saveCollection({ title: input.value });
      await setInCollection(id, entryId, true);
      input.value = '';
      toast('Collection created');
      await load();
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      btn.disabled = false;
    }
  });
  box.querySelector('[data-done]').addEventListener('click', m.close);
  load();
}
