# Auth setup (Supabase)

The app signs users in with **email + password**. Account activation depends on
whether a custom SMTP provider is configured:

| Mode | `mailer_autoconfirm` | Sign-up result |
| --- | --- | --- |
| **Instant** (current, free tier) | `true` | Account is active immediately → dashboard. No email. |
| **Verified** (custom SMTP) | `false` | 6-digit code emailed → user types it → dashboard. |

The current project runs in **instant mode** because Supabase's free-tier default
mailer is hard-capped at **2 emails/hour** for the whole project and does not
allow editing email templates. That cap made email verification unusable.

## Required environment variables

Set these in `.env.local` locally and in **Netlify → Site settings → Environment
variables** for the deployed site (see `.env.example`):

| Variable | Notes |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`) |

`NEXT_PUBLIC_*` values are embedded in the client bundle, so a rebuild/redeploy is
required after changing them.

## Flows

- **Sign up** (`/auth/register`): `signUp`. In instant mode Supabase returns a
  session and the user lands on the dashboard. In verified mode the page shows a
  **6-digit code** screen; the email may contain a link *and* a code, and both
  work.
- **Sign in** (`/auth/login`): `signInWithPassword`. Password only — no second
  factor.
- **Legacy accounts**: accounts created before instant mode that are still
  unconfirmed cannot sign in (Supabase returns `Email not confirmed`). The login
  page explains this; submitting the **sign-up form once** with the same email
  activates the account.
- **Link fallback** (`/auth/callback`): completes confirmation *links* too, so a
  link from the default Supabase mailer still lands on the deployed site.

## Supabase project configuration

Run once (safe to re-run):

```bash
SUPABASE_ACCESS_TOKEN=sbp_... node scripts/configure-supabase-auth.js
```

This sets:

- **Site URL** → `https://m3triad.netlify.app`
- **Redirect allow list** → the site + localhost + Netlify preview URLs
- **OTP length** → `6` (matches the UI)
- **Confirmation mode** → automatic: instant (`autoconfirm: true`) when there is
  no custom SMTP, verified (`autoconfirm: false`) once SMTP is configured.
  Override with `AUTH_AUTOCONFIRM=true|false`.

### Email / OTP limits

| | Default mailer (free tier) | With custom SMTP |
| --- | --- | --- |
| Emails per hour (`rate_limit_email_sent`) | **2** (hard cap, project-wide) | **30** (configurable) |
| Minimum gap between emails (`smtp_max_frequency`) | provider-enforced | 60s |
| OTP verifications / hour (`rate_limit_otp`, `rate_limit_verify`) | 30 | 30 |

The app also guards against slow mailers: Supabase requests time out after 20s
and errors are shown as plain messages (no infinite spinner). The resend button
has a 60s cooldown.

### Enabling 6-digit code emails

1. Create a free SMTP provider. Recommended: **Resend** (3,000 emails/month) —
   verify a domain, or use `onboarding@resend.dev` to test.
   Alternatives: Brevo, or a Gmail **app password**.
2. Add the SMTP settings to `.env.local`:

   ```bash
   SMTP_HOST=smtp.resend.com
   SMTP_PORT=465
   SMTP_USER=resend
   SMTP_PASS=re_xxxxxxxx
   SMTP_ADMIN_EMAIL=you@yourdomain.com
   SMTP_SENDER_NAME=M3 Triad
   ```

3. Re-run `node scripts/configure-supabase-auth.js`.

The script configures the SMTP provider, raises the email cap, turns email
confirmation back on, and switches the templates to `{{ .Token }}`. The app
already renders the 6-digit code screen — no code changes are needed.

## Security note

Instant mode does not prove that a user owns the email address they sign up
with. That is fine for a personal app, but enable SMTP + verified mode before
opening sign-ups to the public.
