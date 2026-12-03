// Sign in: Google (Gmail) or an emailed magic link. No passwords.
import { html, A } from '../lib/dom.js';
import { configured } from '../lib/supabase.js';
import { auth, signInWithGoogle, signInWithEmail } from '../lib/auth.js';
import { errMsg, emptyState } from '../lib/ui.js';

export function loginPage(root) {
  if (!configured) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('Sign-in is unavailable until the database is connected. See SETUP.md.')}</div>`);
  if (auth.user) return void (location.hash = '#/');

  const el = html(`<div class="login" style="--bg:url('${A('imgs/worldview/pc/bg.jpg')}')">
    <div class="login__card panel">
      <img class="login__logo" src="${A('imgs/icon/white-logo-en.png')}" alt="">
      <h1 class="page-title">Sign in</h1>
      <p class="muted">Sign in to share entries, like, comment, bookmark and customize your profile. Browsing needs no account.</p>
      <button class="btn btn--google" data-google>
        <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.5z"/></svg>
        Continue with Google
      </button>
      <div class="or"><span>or use any email</span></div>
      <form class="login__form">
        <input class="input" type="email" name="email" required placeholder="you@example.com" autocomplete="email">
        <button class="btn-gold">Email me a sign-in link</button>
      </form>
      <p class="login__msg" role="status" hidden></p>
      <small class="muted">Open the emailed link in this same browser. A profile is created for you the first time you sign in.</small>
    </div>
  </div>`);
  root.append(el);

  const msg = el.querySelector('.login__msg');
  const show = (text, bad) => {
    msg.hidden = false;
    msg.textContent = text;
    msg.classList.toggle('bad', !!bad);
  };

  el.querySelector('[data-google]').addEventListener('click', async () => {
    const { error } = await signInWithGoogle();
    if (error) show(errMsg(error), true);
  });

  el.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    const email = e.target.email.value.trim();
    btn.disabled = true;
    const { error } = await signInWithEmail(email);
    btn.disabled = false;
    if (error) return show(errMsg(error), true);
    show(`Check ${email} for a sign-in link. You can close this tab after clicking it.`);
  });
}
