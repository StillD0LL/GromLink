# Setup: connect the free database and sign-in

The site is static (GitHub Pages). Posts, profiles, likes, comments and bookmarks live in a free **Supabase** project. No credit card is needed.

Free plan limits (enough for a hobby community): 500 MB database, 1 GB file storage (used only for avatars and banners), 50,000 monthly active users.
A free project **pauses after about 7 days with no visits**. If that happens, open the Supabase dashboard and click **Restore project**.

## 1. Create the Supabase project
1. Sign up at https://supabase.com (GitHub login works) and click **New project**. Pick any name, a strong database password and the region closest to your users.
2. When it is ready, open **SQL Editor → New query**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. It creates the tables, security rules and the `avatars` storage bucket. It is safe to run again after updates.

## 2. Turn on sign-in
**Authentication → Sign In / Providers**
- **Email** is on by default. It sends a one-click sign-in link (no passwords). The built-in mail sender is limited to a few emails per hour; for more, add your own SMTP under **Authentication → Emails → SMTP Settings** (e.g. Resend or Brevo free plans).
- **Google** (for Gmail users):
  1. In https://console.cloud.google.com create a project, then **APIs & Services → OAuth consent screen** (External, add your email as a test user or publish it).
  2. **Credentials → Create credentials → OAuth client ID → Web application**.
  3. Under **Authorized redirect URIs** add the callback URL that Supabase shows on its Google provider page (looks like `https://YOUR-REF.supabase.co/auth/v1/callback`).
  4. Copy the Client ID and Client secret into Supabase's Google provider and enable it.

**Authentication → URL Configuration**
- **Site URL**: `https://stilld0ll.github.io/GromLink/`
- **Redirect URLs**: add both
  - `https://stilld0ll.github.io/GromLink/`
  - `http://localhost:5173/`

## 3. Local development
1. Copy `.env.example` to `.env.local`.
2. From **Project Settings → API** (or **Data API**), copy the **Project URL** and the **anon public** key into it.
3. `npm install` then `npm run dev` and open http://localhost:5173.

Without `.env.local` the site still runs as a read-only preview with a banner.

## 4. Deploy on GitHub Pages
1. In the GitHub repo: **Settings → Secrets and variables → Actions → Variables → New repository variable**, add
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
2. **Settings → Pages → Source: GitHub Actions** (already used by `.github/workflows/deploy.yml`).
3. Push to `main`. The workflow builds with those variables and publishes the site.

The anon key is designed to be public. The rules in `schema.sql` make sure people can only change their own entries, comments, likes, bookmarks and profile.

## Moderation
There is no admin UI. To remove something, open **Table Editor** in Supabase and delete the row (entries, comments or profiles). Deleting a user under **Authentication → Users** removes their profile and everything they posted.
