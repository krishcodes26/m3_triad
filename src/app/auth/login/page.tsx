'use client';

import { useState } from 'react';
import Link from 'next/link';
import { signIn, formatAuthError } from '@/lib/supabase';
import { enableDemoMode } from '@/lib/demo';
import AuthLayout from '@/components/layouts/AuthLayout';
import styles from '../auth.module.css';

interface FormErrors {
  email?: string;
  password?: string;
  submit?: string;
}

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);
  const [needsActivation, setNeedsActivation] = useState(false);

  function validate(): boolean {
    const e: FormErrors = {};
    if (!email.trim()) {
      e.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      e.email = 'Enter a valid email address';
    }
    if (!password) e.password = 'Password is required';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    setErrors({});
    setNeedsActivation(false);

    try {
      const { error } = await signIn(email, password);

      if (error) {
        if (/confirm|not verified|verification/i.test(error.message || '')) {
          setNeedsActivation(true);
          setErrors({
            submit: 'This account was created before instant activation was enabled. Activate it once on the sign-up page using the same email.',
          });
        } else {
          setErrors({ submit: 'Invalid email or password.' });
        }
        setLoading(false);
        return;
      }
    } catch (err) {
      setErrors({ submit: formatAuthError(err) });
      setLoading(false);
      return;
    }

    // Full navigation so the auth provider always boots with the new session.
    window.location.assign('/dashboard');
  }

  function handleDemoLogin() {
    setErrors({});
    // Local, self-contained demo — no network, no email, cannot fail.
    enableDemoMode();
    window.location.assign('/dashboard');
  }

  return (
    <AuthLayout mode="login" step="credentials">
      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <span className={styles.panelKicker}>
            <span className={styles.noteDot} aria-hidden="true" /> Operator sign in
          </span>
          <h2 className={styles.panelTitle}>Sign in</h2>
          <p className={styles.panelSub}>Enter your credentials to open your command center.</p>
        </div>

        <form onSubmit={handleLogin} className={styles.form} noValidate>
          <div className={styles.field}>
            <label htmlFor="email" className={styles.label}>Email address</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrors((p) => ({ ...p, email: undefined, submit: undefined }));
                setNeedsActivation(false);
              }}
              disabled={loading}
              className={`${styles.input} ${errors.email ? styles.inputError : ''}`}
            />
            {errors.email && <p className={styles.fieldError}>{errors.email}</p>}
          </div>

          <div className={styles.field}>
            <label htmlFor="password" className={styles.label}>Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrors((p) => ({ ...p, password: undefined, submit: undefined }));
                setNeedsActivation(false);
              }}
              disabled={loading}
              className={`${styles.input} ${errors.password ? styles.inputError : ''}`}
            />
            {errors.password && <p className={styles.fieldError}>{errors.password}</p>}
          </div>

          {errors.submit && <div className={styles.submitError} role="alert">{errors.submit}</div>}

          {needsActivation && (
            <p className={styles.note}>
              <span className={styles.noteDot} aria-hidden="true" />
              <span>
                <Link href="/auth/register" className={styles.link}>Activate this account</Link> on the
                sign-up page with the same email — it takes a second and needs no email confirmation.
              </span>
            </p>
          )}

          <button type="submit" className={`btn-primary ${styles.submit}`} disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>

          <div className={styles.divider}>or</div>

          <button type="button" className={`btn-secondary ${styles.submit}`} onClick={handleDemoLogin} disabled={loading}>
            Quick access (demo account)
          </button>

          <p className={styles.switchLink}>
            Don&apos;t have an account?{' '}
            <Link href="/auth/register" className={styles.link}>Create one</Link>
          </p>
        </form>
      </div>
    </AuthLayout>
  );
}
