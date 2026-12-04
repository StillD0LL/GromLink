// Session + current profile store.
import { sb, configured } from './supabase.js';
import { BASE } from './dom.js';

const listeners = new Set();
const state = { session: null, user: null, profile: null, ready: false };

export const auth = state;
export const onAuthChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((fn) => fn(state));

async function loadProfile() {
  if (!state.user) return (state.profile = null);
  const { data } = await sb.from('profiles').select('*').eq('id', state.user.id).maybeSingle();
  state.profile = data;
}

export async function refreshProfile() {
  await loadProfile();
  emit();
}

export async function initAuth() {
  if (!configured) {
    state.ready = true;
    return state;
  }
  const { data } = await sb.auth.getSession();
  state.session = data.session;
  state.user = data.session?.user ?? null;
  await loadProfile();
  state.ready = true;

  sb.auth.onAuthStateChange(async (event, session) => {
    const changed = (session?.user?.id ?? null) !== (state.user?.id ?? null);
    state.session = session;
    state.user = session?.user ?? null;
    if (changed || event === 'USER_UPDATED') {
      // The profile row is created by a DB trigger; it may lag a moment behind first sign-in.
      await loadProfile();
      if (state.user && !state.profile) {
        await new Promise((r) => setTimeout(r, 800));
        await loadProfile();
      }
      emit();
    }
  });
  return state;
}

/** Where OAuth / magic links should send people back to (the site root on this host). */
const redirectTo = () => `${location.origin}${BASE}`;

/** Sign in (or sign up) with an OAuth provider: 'google' or 'discord'. */
export function signInWith(provider) {
  sessionStorage.setItem('aa-after-login', location.hash.startsWith('#/login') ? '#/' : location.hash || '#/');
  return sb.auth.signInWithOAuth({ provider, options: { redirectTo: redirectTo(), ...(provider === 'discord' && { scopes: 'identify email' }) } });
}
export function signInWithEmail(email) {
  sessionStorage.setItem('aa-after-login', '#/');
  return sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
}

export async function signOut() {
  await sb.auth.signOut();
  location.hash = '#/';
}

/** For pages that need a signed-in user: sends them to the login page. */
export function requireAuth() {
  if (state.user) return true;
  sessionStorage.setItem('aa-after-login', location.hash || '#/');
  location.hash = '#/login';
  return false;
}

/** After sign-in, return to the page the user was on (consumed once). */
export function takeAfterLogin() {
  const h = sessionStorage.getItem('aa-after-login');
  sessionStorage.removeItem('aa-after-login');
  return h;
}
