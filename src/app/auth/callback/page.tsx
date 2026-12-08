'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { EmailOtpType } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import AuthLayout from '@/components/layouts/AuthLayout';
import styles from '../auth.module.css';

/**
 * Landing page for email confirmation links.
 *
 * The primary flow is a typed 6-digit code, but a confirmation link (Supabase
 * default mailer) can land here. It handles both the PKCE (`?code=`) and
 * implicit (`#access_token=`, parsed by supabase-js) formats and forwards the
 * user to the dashboard once a session exists.
 */
export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState('Confirming your email address…');

  useEffect(() => {
    let settled = false;

    async function run() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const tokenHash = params.get('token_hash');
      const type = (params.get('type') as EmailOtpType | null) ?? 'signup';

      try {
        if (code) {
          await supabase.auth.exchangeCodeForSession(code);
        } else if (tokenHash) {
          await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
        }
      } catch {
        /* fall through to the session check below */
      }

      const { data } = await supabase.auth.getSession();
      if (data.session) {
        settled = true;
        router.replace('/dashboard');
        return;
      }

      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session && !settled) {
          settled = true;
          router.replace('/dashboard');
        }
      });

      window.setTimeout(() => {
        sub.subscription.unsubscribe();
        if (!settled) {
          setMessage('We could not confirm that link. Please sign in and request a new 6-digit code.');
          window.setTimeout(() => router.replace('/auth/login'), 2600);
        }
      }, 4000);
    }

    run();
  }, [router]);

  return (
    <AuthLayout mode="login">
      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <span className={styles.panelKicker}>
            <span className={styles.noteDot} aria-hidden="true" /> Verification
          </span>
          <h2 className={styles.panelTitle}>Confirming</h2>
          <p className={styles.panelSub}>{message}</p>
        </div>
        <div className={styles.form}>
          <p className={styles.note}>
            <span className={styles.noteDot} aria-hidden="true" />
            <span>Prefer a code? Sign in and choose &ldquo;Email me a 6-digit code&rdquo;.</span>
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
