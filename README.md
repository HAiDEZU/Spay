# SPay Tracker

A responsive SPayLater and personal payment tracker built with React, TypeScript, Tailwind CSS, SheetJS, browser-based Tesseract OCR, and optional Supabase cloud sync.

## What is included

- Monthly and annual payment tracking in Philippine Peso.
- Excel/CSV import and Excel backup export.
- Independent local screenshot OCR with editable product names and prices.
- Exact scanned rows saved into the selected person’s Monthly Tracker breakdown.
- Unpaid, partial, and paid controls at person and item level.
- Supabase Auth for the admin workspace.
- Supabase Postgres storage protected by Row Level Security.
- Stable, read-only payee links with automatic realtime updates.
- A GitHub Actions workflow for GitHub Pages.
- Local browser storage as an offline cache and migration source.

## Local development

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Fill in `.env` after completing the Supabase setup below. Without Supabase variables, the app remains usable in local-only mode and creates legacy snapshot guest links.

## Supabase database setup

### 1. Create a Supabase project

1. Create a project at <https://supabase.com/dashboard>.
2. Wait for the database to finish provisioning.
3. Open **SQL Editor**, create a new query, paste the complete contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.

The schema creates:

- `people`, including a unique private share token per payee;
- `payment_items`, containing product names, exact scanned prices, payment amounts, and status data;
- `source_batches`, containing import metadata but not screenshot image bytes;
- owner-only RLS policies for all tracker tables;
- authenticated admin sync functions;
- a sanitized payee-read function;
- a public token-specific realtime invalidation event.

### 2. Configure authentication

1. Open **Authentication → URL Configuration**.
2. Set **Site URL** to the final GitHub Pages URL, for example:

   ```text
   https://YOUR_USERNAME.github.io/YOUR_REPOSITORY/
   ```

3. Add the same URL under **Redirect URLs**. You may also add `http://localhost:5173/**` for development.
4. Keep Email authentication enabled.
5. Create the first account from the app’s **Create account** screen. If email confirmation is enabled, confirm the email before signing in.
6. For a private single-admin tracker, disable new user sign-ups after creating the admin account.

Every signed-in account receives an isolated tracker because every RLS policy checks `auth.uid()`.

### 3. Enable public realtime channels

Open **Realtime → Settings** and leave **Allow public access to channels** enabled. Payee channels use an unguessable share token as the topic. Broadcasts contain only an update notification; the browser then refetches sanitized payee data through the database function. Raw payment rows, notes, screenshots, and other names are never broadcast.

### 4. Add local environment variables

Open the project’s **Connect** dialog and copy the Project URL and publishable key into `.env`:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

Older projects can use `VITE_SUPABASE_ANON_KEY` instead. Never use a Supabase secret key or `service_role` key in a browser application.

Restart `npm run dev` after editing `.env`. The admin route will now require Supabase sign-in.

## Data migration and synchronization

When an authenticated user opens the configured app:

- existing Supabase records are loaded into the tracker;
- if the cloud tracker is empty but this browser contains local records, the local tracker is uploaded automatically;
- later changes are saved locally immediately and synchronized to Supabase after a short delay;
- scanned product names and prices are stored as ordinary `payment_items`, so clicking a name in Monthly Tracker shows the same scanned breakdown;
- screenshot images remain only in the importing browser to avoid uploading private images and exhausting database storage.

Continue exporting periodic Excel backups even with cloud sync.

## Live payee links

1. Sign in to the admin route.
2. Add or import payment items and assign them to a name.
3. Click **Share view**.
4. Select the client and an optional month.
5. Click **Copy live link**.

The resulting `#/payee/<private-token>/<period>` link is stable. When the admin records an unpaid, partial, or paid update, an open payee view refetches the sanitized data automatically. Anyone holding the link can view that payee’s totals, so send it privately.

Legacy `#/view/<snapshot>` links still work when Supabase is not configured, but they do not update automatically.

## Publish with GitHub Pages

This repository includes [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).

### 1. Create repository secrets

In the GitHub repository, open **Settings → Secrets and variables → Actions** and add:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

The publishable key is designed for public clients; security comes from the RLS policies in `supabase/schema.sql`. Storing it as a repository secret still keeps configuration out of source files.

### 2. Enable Pages

1. Open **Settings → Pages**.
2. Under **Build and deployment**, select **GitHub Actions** as the source.
3. Push the project to the `main` branch or manually run **Deploy SPay Tracker to GitHub Pages** from the Actions tab.
4. After deployment, update the Supabase Site URL and Redirect URLs to the exact Pages URL.

The workflow runs `npm ci`, validates TypeScript, builds the single-file static app, and publishes `dist` automatically. Hash routing means no server rewrite configuration or `404.html` fallback is required.

## Manual static build

```powershell
npm run build
```

The publishable website is generated in `dist`. Upload the contents of `dist` to any static host. Supabase remains the database and authentication service regardless of which static host serves the frontend.

## Security notes

- Admin tables deny anonymous access and are isolated by `owner_id` RLS policies.
- Payees cannot edit payment records.
- Payee RPC results exclude admin notes, screenshots, other people, and owner identifiers.
- Live links are bearer links: possession grants read-only access to that payee’s sanitized data.
- Rotate a payee token in Supabase if a link is accidentally made public.
- Do not commit `.env`, secret keys, Excel backups, or screenshots.
