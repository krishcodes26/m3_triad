'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { signUp, verifyOtp, resendSignupOtp, formatAuthError } from '@/lib/supabase';
import AuthLayout from '@/components/layouts/AuthLayout';
import styles from '../auth.module.css';

type Step = 'register' | 'otp';

interface FormErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  otp?: string;
  submit?: string;
}

export default function RegisterPage() {
  const [step, setStep] = useState<Step>('register');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  // ── Step 1: create the account ──────────────────────────────────────────────

  function validateRegister(): boolean {
    const e: FormErrors = {};
    if (!fullName.trim()) e.fullName = 'Full name is required';
    if (!email.trim()) {
      e.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      e.email = 'Enter a valid email address';
    }
    if (!password) {
      e.password = 'Password is required';
    } else if (password.length < 6) {
      e.password = 'Password must be at least 6 characters';
    }
    if (!confirmPassword) {
      e.confirmPassword = 'Please confirm your password';
    } else if (password !== confirmPassword) {
      e.confirmPassword = 'Passwords do not match';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!validateRegister()) return;
    setLoading(true);
    setErrors({});

    try {
      const { data, error } = await signUp(email, password, fullName);

      if (error) {
        if (/already registered|already exists/i.test(error.message || '')) {
          setErrors({ submit: 'An account with this email already exists. Sign in instead.' });
        } else {
          setErrors({ submit: formatAuthError(error) });
        }
        setLoading(false);
        return;
      }

      // Auto-confirm projects return a session straight away.
      if (data.session) {
        window.location.assign('/dashboard');
        return;
      }

      // Supabase returns an empty identities array when the email already exists.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setErrors({ submit: 'An account with this email already exists. Try signing in instead.' });
        setLoading(false);
        return;
      }

      setLoading(false);
      setStep('otp');
      setResendCooldown(60);
      otpRefs.current[0]?.focus();
    } catch (err) {
      setErrors({ submit: formatAuthError(err) });
      setLoading(false);
    }
  }

  // ── Step 2: verify the 6-digit code ─────────────────────────────────────────

  function handleOtpChange(index: number, value: string) {
    const digit = value.replace(/\D/g, '').slice(-1);
    const next = [...otp];
    next[index] = digit;
    setOtp(next);
    setErrors((prev) => ({ ...prev, otp: undefined }));
    if (digit && index < 5) otpRefs.current[index + 1]?.focus();
  }

  function handleOtpKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (otp[index]) {
        const next = [...otp];
        next[index] = '';
        setOtp(next);
      } else if (index > 0) {
        otpRefs.current[index - 1]?.focus();
      }
    }
    if (e.key === 'ArrowLeft' && index > 0) otpRefs.current[index - 1]?.focus();
    if (e.key === 'ArrowRight' && index < 5) otpRefs.current[index + 1]?.focus();
  }

  function handleOtpPaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = [...otp];
    pasted.split('').forEach((ch, i) => { if (i < 6) next[i] = ch; });
    setOtp(next);
    otpRefs.current[Math.min(pasted.length, 5)]?.focus();
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    const token = otp.join('');
    if (token.length < 6) {
      setErrors({ otp: 'Enter all 6 digits' });
      return;
    }
    setLoading(true);
    setErrors({});

    try {
      const { error } = await verifyOtp(email, token, 'signup');

      if (error) {
        setErrors({ otp: error.message.includes('expired') ? 'Code expired — request a new one' : 'Invalid code, please try again' });
        setLoading(false);
        return;
      }
    } catch (err) {
      setErrors({ otp: formatAuthError(err) });
      setLoading(false);
      return;
    }

    window.location.assign('/dashboard');
  }

  async function handleResend() {
    if (resendCooldown > 0) return;
    setLoading(true);
    try {
      const { error } = await resendSignupOtp(email);
      if (error) {
        setErrors({ submit: formatAuthError(error) });
        setLoading(false);
        setResendCooldown(60);
        return;
      }
    } catch (err) {
      setErrors({ submit: formatAuthError(err) });
      setLoading(false);
      return;
    }
    setOtp(['', '', '', '', '', '']);
    setErrors({});
    setLoading(false);
    setResendCooldown(60);
    otpRefs.current[0]?.focus();
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const verified = otp.filter(Boolean).length === 6;

  return (
    <AuthLayout mode="register" step={step === 'otp' ? 'otp' : 'credentials'}>
      {step === 'otp' ? (
        <div className={styles.panel}>
          <div className={styles.panelHead}>
            <span className={styles.panelKicker}>
              <span className={styles.noteDot} aria-hidden="true" /> Verification
            </span>
            <h2 className={styles.panelTitle}>Check your email</h2>
            <p className={styles.panelSub}>
              We sent a verification message to<br />
              <strong>{email}</strong>
            </p>
          </div>

          <form onSubmit={handleVerifyOtp} className={styles.form}>
            <p className={styles.note}>
              <span className={styles.noteDot} aria-hidden="true" />
              <span>Open the email and click the <strong>confirmation link</strong> to activate your account.</span>
            </p>

            <div className={styles.divider}>or enter the 6-digit code</div>

            <div className={styles.otpRow} onPaste={handleOtpPaste}>
              {otp.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => { otpRefs.current[i] = el; }}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  disabled={loading}
                  className={`${styles.otpBox} ${errors.otp ? styles.otpBoxError : ''} ${digit ? styles.otpBoxFilled : ''}`}
                  aria-label={`Digit ${i + 1}`}
                  autoFocus={i === 0}
                />
              ))}
            </div>

            {errors.otp && <p className={styles.fieldError}>{errors.otp}</p>}

            <button type="submit" className={`btn-primary ${styles.submit}`} disabled={loading || !verified}>
              {loading ? 'Verifying…' : 'Verify & continue'}
            </button>

            <div className={styles.resendRow}>
              <span>Didn&apos;t receive it?</span>
              <button type="button" onClick={handleResend} disabled={resendCooldown > 0 || loading} className={styles.resendBtn}>
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => { setStep('register'); setOtp(['', '', '', '', '', '']); setErrors({}); }}
              className={styles.backBtn}
            >
              ← Change email
            </button>
          </form>
        </div>
      ) : (
        <div className={styles.panel}>
          <div className={styles.panelHead}>
            <span className={styles.panelKicker}>
              <span className={styles.noteDot} aria-hidden="true" /> Create operator
            </span>
            <h2 className={styles.panelTitle}>Create account</h2>
            <p className={styles.panelSub}>Start your Mind · Muscle · Money progression.</p>
          </div>

          <form onSubmit={handleRegister} className={styles.form}>
            <div className={styles.field}>
              <label htmlFor="fullName" className={styles.label}>Full name</label>
              <input
                id="fullName"
                type="text"
                autoComplete="name"
                placeholder="Your full name"
                value={fullName}
                onChange={(e) => { setFullName(e.target.value); setErrors((p) => ({ ...p, fullName: undefined })); }}
                disabled={loading}
                className={`${styles.input} ${errors.fullName ? styles.inputError : ''}`}
              />
              {errors.fullName && <p className={styles.fieldError}>{errors.fullName}</p>}
            </div>

            <div className={styles.field}>
              <label htmlFor="email" className={styles.label}>Email address</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="[EMAIL]"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setErrors((p) => ({ ...p, email: undefined })); }}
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
                autoComplete="new-password"
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setErrors((p) => ({ ...p, password: undefined })); }}
                disabled={loading}
                className={`${styles.input} ${errors.password ? styles.inputError : ''}`}
              />
              {errors.password && <p className={styles.fieldError}>{errors.password}</p>}
            </div>

            <div className={styles.field}>
              <label htmlFor="confirmPassword" className={styles.label}>Confirm password</label>
              <input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setErrors((p) => ({ ...p, confirmPassword: undefined })); }}
                disabled={loading}
                className={`${styles.input} ${errors.confirmPassword ? styles.inputError : ''}`}
              />
              {errors.confirmPassword && <p className={styles.fieldError}>{errors.confirmPassword}</p>}
            </div>

            {errors.submit && <div className={styles.submitError} role="alert">{errors.submit}</div>}

            <button type="submit" className={`btn-primary ${styles.submit}`} disabled={loading}>
              {loading ? 'Creating account…' : 'Create account'}
            </button>

            <p className={styles.note}>
              <span className={styles.noteDot} aria-hidden="true" />
              <span>Your account is activated <strong>instantly</strong> — no email confirmation needed.</span>
            </p>

            <p className={styles.switchLink}>
              Already have an account?{' '}
              <Link href="/auth/login" className={styles.link}>Sign in</Link>
            </p>
          </form>
        </div>
      )}
    </AuthLayout>
  );
}
