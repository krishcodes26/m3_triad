/**
 * Configure the M3 Triad Supabase auth project.
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_... node scripts/configure-supabase-auth.js
 *
 * Get a personal access token from: Supabase dashboard → Account → Access Tokens.
 *
 * Safe to re-run. Steps:
 *   1. (optional) Configure a custom SMTP provider from SMTP_* env vars.
 *   2. Fix the Auth Site URL, redirect allow list, OTP length and email
 *      confirmation mode.
 *   3. (only when SMTP is configured) switch the confirmation / magic-link
 *      emails from a link to a 6-digit code.
 *
 * Email confirmation mode
 * -----------------------
 * The free-tier built-in mailer is hard-capped at 2 emails/hour for the whole
 * project and does not allow editing email templates. That makes email
 * verification unusable for real sign-ups, so by default this script turns
 * email confirmation OFF (`mailer_autoconfirm: true`): accounts are activated
 * the moment they are created and sign-in works immediately.
 *
 * As soon as a custom SMTP provider is configured, the script flips
 * confirmation back ON and switches the emails to a 6-digit `{{ .Token }}`
 * code (the app already has the code screen).
 *
 * Override the mode explicitly with:
 *   AUTH_AUTOCONFIRM=true   (instant activation, no email)
 *   AUTH_AUTOCONFIRM=false  (email verification: link or 6-digit code)
 *
 * SMTP env vars:
 *   SMTP_HOST          e.g. smtp.resend.com
 *   SMTP_PORT          e.g. 465
 *   SMTP_USER          e.g. resend
 *   SMTP_PASS          e.g. re_xxx
 *   SMTP_ADMIN_EMAIL   the From address, e.g. onboarding@resend.dev
 *   SMTP_SENDER_NAME   e.g. M3 Triad
 */

const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || 'zdvqqsoijmixjhaqrugi';
const SITE_URL = process.env.SITE_URL || 'https://m3triad.netlify.app';
const ACCESS_TOKEN = process.env.SUPABASE_ACCESS_TOKEN;

if (!ACCESS_TOKEN) {
  console.error('Missing SUPABASE_ACCESS_TOKEN. Get one from Supabase → Account → Access Tokens.');
  process.exit(1);
}

const ENDPOINT = `https://api.supabase.com/v1/projects/${PROJECT_REF}/config/auth`;

const confirmationTemplate = `<h2>Confirm your email</h2>

<p>Use the 6-digit code below to finish creating your M3 Triad account:</p>

<p style="font-size:30px;font-weight:700;letter-spacing:8px;">{{ .Token }}</p>

<p>This code expires in 1 hour. If you didn't create an account, you can safely ignore this email.</p>`;

const magicLinkTemplate = `<h2>Your sign-in code</h2>

<p>Use the 6-digit code below to sign in to M3 Triad:</p>

<p style="font-size:30px;font-weight:700;letter-spacing:8px;">{{ .Token }}</p>

<p>This code expires shortly and can only be used once. If you didn't request it, you can ignore this email.</p>`;

async function patch(payload) {
  const res = await fetch(ENDPOINT, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

async function main() {
  const smtpConfigured = Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_ADMIN_EMAIL,
  );

  const autoconfirm = process.env.AUTH_AUTOCONFIRM
    ? process.env.AUTH_AUTOCONFIRM === 'true'
    : !smtpConfigured;

  // ── 1. Custom SMTP (optional, needed for code emails on the free tier) ────
  if (smtpConfigured) {
    const smtp = await patch({
      smtp_host: process.env.SMTP_HOST,
      smtp_port: Number(process.env.SMTP_PORT || 465),
      smtp_user: process.env.SMTP_USER,
      smtp_pass: process.env.SMTP_PASS,
      smtp_admin_email: process.env.SMTP_ADMIN_EMAIL,
      smtp_sender_name: process.env.SMTP_SENDER_NAME || 'M3 Triad',
      rate_limit_email_sent: 30,
    });
    if (!smtp.ok) {
      console.error(`❌ Could not configure SMTP (${smtp.status}):`, smtp.body.message || smtp.body);
      process.exit(1);
    }
    console.log('✅ Custom SMTP configured — email cap raised to', smtp.body.rate_limit_email_sent, '/hour');
  } else {
    console.log('ℹ️  No SMTP_* env vars found — using the default mailer (2 emails/hour).');
  }

  // ── 2. Site URL, redirect allow list, OTP length, confirmation mode ───────
  const base = await patch({
    site_url: SITE_URL,
    uri_allow_list: `${SITE_URL}/**,https://**.netlify.app/**,http://localhost:3000/**`,
    mailer_otp_length: 6,
    mailer_autoconfirm: autoconfirm,
  });

  if (!base.ok) {
    console.error(`❌ Could not update the base auth config (${base.status}):`, base.body.message || base.body);
    process.exit(1);
  }
  console.log('✅ Site URL, redirect allow list, OTP length and confirmation mode updated');
  console.log('   site_url          :', base.body.site_url);
  console.log('   uri_allow_list    :', base.body.uri_allow_list);
  console.log('   mailer_otp_length :', base.body.mailer_otp_length);
  console.log('   mailer_autoconfirm:', base.body.mailer_autoconfirm);

  // ── 3. Email templates → 6-digit code (only meaningful with SMTP) ─────────
  if (autoconfirm) {
    console.log('\nℹ️  Email confirmation is OFF: new accounts activate instantly and');
    console.log('   no verification email is sent. Add SMTP_* vars and re-run to');
    console.log('   switch to 6-digit code verification.');
    return;
  }

  const templates = await patch({
    mailer_subjects_confirmation: 'Your M3 Triad verification code',
    mailer_templates_confirmation_content: confirmationTemplate,
    mailer_subjects_magic_link: 'Your M3 Triad sign-in code',
    mailer_templates_magic_link_content: magicLinkTemplate,
  });

  if (templates.ok) {
    console.log('✅ Confirmation + magic-link emails now send a 6-digit code');
  } else {
    console.warn('\n⚠️  Email templates were NOT changed.');
    console.warn(`   ${templates.body.message || JSON.stringify(templates.body)}`);
    console.warn('\n   Add a custom SMTP provider and re-run to email a 6-digit code:');
    console.warn(`   https://supabase.com/dashboard/project/${PROJECT_REF}/auth/smtp`);
  }
}

main();
