# Setup: connect the free database and sign-in

The site is static (GitHub Pages). Posts, profiles, likes, comments and bookmarks live in a free **Supabase** project. No credit card is needed.

Free plan limits (enough for a hobby community): 500 MB database, 1 GB file storage (not used: avatars, banners and shared images are all links to images hosted elsewhere), 50,000 monthly active users.
A free project **pauses after about 7 days with no visits**. If that happens, open the Supabase dashboard and click **Restore project**.

## 1. Create the Supabase project
1. Sign up at https://supabase.com (GitHub login works) and click **New project**. Pick any name, a strong database password and the region closest to your users.
2. When it is ready, open **SQL Editor → New query**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. It creates the tables and security rules. It is safe to run again after updates.

## 2. Turn on sign-in
The site offers three ways to sign in: **Continue with Google**, **Continue with Discord** and **Email me a sign-in link**. None uses passwords; the first sign-in also creates the account. Do the parts below in order. Menu names can shift slightly as Supabase and Google update their dashboards; if a name doesn't match exactly, look for the closest one.

### 2a. Email sign-in links (already on)
1. In your Supabase project, click **Authentication** in the left sidebar (the person icon), then **Sign In / Providers**.
2. Check that **Email** is enabled. It is on by default, so usually there's nothing to change.
3. Optional, but recommended before you share the site: Supabase's built-in email sender only sends a few emails per hour across all users, and is meant for testing. To lift that limit:
   1. Create a free account with an email service such as **Resend** (resend.com) or **Brevo** (brevo.com) and follow its steps to get SMTP details (host, port, username, password).
   2. In Supabase go to **Authentication → Emails → SMTP Settings**, turn on **Enable custom SMTP**, paste those details, set the sender email and name (for example "Abyss Archive"), and save.
4. Optional: under **Authentication → Emails → Templates → Magic Link** you can change the wording of the sign-in email.

### 2b. Sign in with Google
This needs a free Google Cloud project, which gives you a **Client ID** and **Client secret** that you paste into Supabase. No card is needed.

**First, copy the callback URL from Supabase**
1. In Supabase go to **Authentication → Sign In / Providers → Google** and open it.
2. Find the **Callback URL (for OAuth)**. It looks like `https://YOUR-REF.supabase.co/auth/v1/callback`. Copy it and keep this tab open.

**Then, set up Google Cloud** (in a new tab)
1. Go to https://console.cloud.google.com and sign in with your Google account.
2. Create a project: click the project picker at the top of the page → **New project** → name it (for example "GromLink") → **Create**. Make sure the new project is selected in the picker afterwards.
3. Set up the consent screen (the page people see when they pick their Google account). Open the menu (☰) → **APIs & Services → OAuth consent screen**. On newer consoles this is called **Google Auth Platform**; click **Get started** if asked.
   - **App name**: Abyss Archive. **User support email**: your email.
   - **Audience / User type**: **External** (so anyone with a Google account can sign in).
   - **Developer contact email**: your email. Agree to the policy and click **Create** / **Save**.
   - Scopes: you don't need to add any. Supabase only asks for the basics (email, name and profile picture).
4. Publish the app so anyone can sign in: go to **Audience** (or the consent screen's **Publishing status**) and click **Publish app**. While it says **Testing**, only the email addresses you add under **Test users** can sign in. A basic sign-in app like this doesn't need Google's verification review.
5. Create the credentials: go to **Clients** (or **APIs & Services → Credentials → Create credentials → OAuth client ID**).
   - **Application type**: **Web application**. **Name**: anything, e.g. "Supabase".
   - **Authorized JavaScript origins**: add `https://stilld0ll.github.io` and `http://localhost:5173`.
   - **Authorized redirect URIs**: click **Add URI** and paste the Supabase callback URL you copied above. This must match exactly.
   - Click **Create**. A box shows your **Client ID** and **Client secret**. Copy both, or download the JSON. You can always see them again under **Clients**.

**Finally, back in Supabase**
1. On the **Google** provider page, turn on **Enable Sign in with Google**.
2. Paste the **Client ID** into **Client IDs** and the **Client secret** into **Client Secret (for OAuth)**.
3. Click **Save**.

### 2b-2. Sign in with Discord
This needs a free Discord application, which gives you a **Client ID** and **Client Secret**.

1. In Supabase go to **Authentication → Sign In / Providers → Discord**, open it, and copy the **Callback URL (for OAuth)** (`https://YOUR-REF.supabase.co/auth/v1/callback`, the same one as Google's).
2. In a new tab go to https://discord.com/developers/applications, sign in, click **New Application**, name it "Abyss Archive" and create it. The name and icon (under **General Information**) are what people see on Discord's "Authorize" screen.
3. Open **OAuth2** in the left menu:
   - Under **Redirects**, click **Add Redirect**, paste the Supabase callback URL, and click **Save Changes**.
   - Copy the **Client ID**. Click **Reset Secret** to show the **Client Secret** and copy it (Discord shows it only once; reset again if you lose it).
4. Back in Supabase on the **Discord** provider page, turn on **Enable Sign in with Discord**, paste the **Client ID** and **Client Secret**, and click **Save**.

New Discord users get their Discord username as their handle and their Discord display name and avatar on their profile; they can change all of these under Customize profile. Supabase needs a **verified email** on the Discord account: people whose Discord email isn't verified see "Sign-in failed: Error getting user email from external provider" and need to verify it in Discord (User Settings → My Account) first.

If someone signs in with Google and with Discord using the same email address, Supabase treats them as the same account.

### 2c. Tell Supabase where your site lives
After someone signs in, Supabase sends them back to your site. It only sends them to addresses on this list, so both your live site and your local test copy need to be on it.
1. Go to **Authentication → URL Configuration**.
2. **Site URL**: `https://stilld0ll.github.io/GromLink/` (the default page to return to). Click **Save**.
3. Under **Redirect URLs**, click **Add URL** and add each of these, saving after each one:
   - `https://stilld0ll.github.io/GromLink/`
   - `http://localhost:5173/`

### Check it works
Once part 3 below is done (keys in `.env.local`), run the site locally, click **Sign in**, and try each button. Common problems:
- **"redirect_uri_mismatch" from Google**: the redirect URI in Google Cloud doesn't exactly match Supabase's callback URL. Copy it again and paste it with no spaces or extra slash.
- **"Access blocked" / "app has not completed verification"**: the Google app is still in **Testing**. Publish it (step 4) or add your email as a test user.
- **You land on the wrong page, or are signed out after clicking the email link**: the address isn't in the **Redirect URLs** list, or you opened the link in a different browser from the one you requested it in.
- **No email arrives**: check spam, and remember the built-in sender's hourly limit (see 2a).

## 3. Local development
1. Copy `.env.example` to `.env.local`.
2. From **Project Settings → API** (or **Data API**), copy the **Project URL** and the **anon public** key into it.
3. `npm install` then `npm run dev` and open http://localhost:5173.

Without `.env.local` the site still runs as a read-only preview with a banner.

## 4. Deploy on GitHub Pages
1. In the GitHub repo: **Settings → Secrets and variables → Actions → Variables → New repository variable**, add
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   Then under **Secrets → New repository secret** (a *secret*, never a variable), add
   - `SUPABASE_SERVICE_ROLE_KEY`: a **secret key** (`sb_secret_…`) from Supabase → Project Settings → API Keys. Create one there named e.g. `github-actions`, so you can revoke it on its own. The legacy `service_role` key (`eyJ…`, under *Legacy API keys*) also works. Only the hourly job uses it, to read **Feed** entries' addresses, which are private: a feed link can hold a password or key, so only the entry's author and admins can see it (`feed_sources` table). Without this secret, feeds are not read. Never put this key in a `VITE_` variable or `.env.local`, because those end up in the public site.
2. **Settings → Pages → Source: GitHub Actions** (already used by `.github/workflows/deploy.yml`).
3. Push to `main`. The workflow builds with those variables and publishes the site.

The workflow also runs **every hour**. Each run runs `scripts/prerender.mjs`, which:
- makes a small preview page for every entry (`…/GromLink/e/<id>/`), so share links pasted into Discord, X or Reddit show the title, description and first image;
- checks entry links and images (each entry about once a day) and saves the results, which add the **⚠ Link may be broken** flag to cards.
- copies the current info and latest 5 releases of every GitHub repository entry into the site (`gh/`), using the workflow's own token. Visitors' browsers then don't call GitHub, so GitHub's limit of 60 calls an hour per visitor isn't a problem. Each repo is refreshed at most every 2 hours and unchanged data costs nothing (conditional requests). Entries shared since the last run fetch from GitHub directly, cached for 6 hours in the visitor's browser.
- visits each entry link (at most once a day, new or changed links first) to read the page's preview tags and whether it answered, and writes the result to `sites.json`. The entry page and cards read that file, so visitors' browsers never fetch the sites themselves. Website previews appear after the first run, with nothing to set up.
- reads every **Feed** entry's RSS, Atom or JSON feed and saves its newest 30 posts (titles, links, dates, short summaries and picture *addresses*) under `feeds/`. Pictures are never downloaded or stored: the site shows them straight from their own address. Posts that drop off a short feed are kept; if a feed can't be read, the posts from the last good read stay up with a warning. The feed's address, the feed a page points to, and the feed's name and site are never written out, and post links or pictures that contain a piece of the address (a token, say) are dropped.

GitHub pauses scheduled workflows after 60 days with no commits. If that happens, open **Actions → Deploy to GitHub Pages → Enable workflow**.

The anon key is designed to be public. The rules in `schema.sql` make sure people can only change their own entries, comments, likes, bookmarks and profile.

## Moderation (admin)
Make your own account an admin: sign in on the site once, then run this in the **SQL Editor** (use your handle, without the @):

```sql
update public.profiles set is_admin = true where handle = 'your_handle';
```

Admins see extra buttons on every entry (**Feature on home**, **Hide**, **Delete**) and on every comment (**Hide**, **Delete**). Hidden posts stay visible only to their author and admins. Featured entries are pinned at the top of the home page. Admins also skip the daily limits.

Daily limits per user (in `schema.sql`, function `rate_limit`): 20 entries, 50 comments, 200 follows and 20 new collections per 24 hours.

To remove a user completely, delete them under **Authentication → Users**. This removes their profile and everything they posted.
