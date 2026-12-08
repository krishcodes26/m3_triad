'use client';

import React, { ReactNode } from 'react';
import Link from 'next/link';
import styles from './AuthLayout.module.css';

type Mode = 'login' | 'register';
type Step = 'credentials' | 'otp';

interface AuthLayoutProps {
  mode: Mode;
  step?: Step;
  children: ReactNode;
}

const COPY: Record<Mode, { code: string; titleA: string; titleB: string; lead: string }> = {
  login: {
    code: 'ACCESS PROTOCOL // SIGN IN',
    titleA: 'Welcome back,',
    titleB: 'operator.',
    lead: 'Sign in to resume your Tri-Vector progression. Your Mind, Muscle and Money records are exactly where you left them.',
  },
  register: {
    code: 'ONBOARDING PROTOCOL // PHASE 00',
    titleA: 'Level up reality.',
    titleB: 'Forge your character.',
    lead: 'Turn meaningful real-life actions into RPG progression. Master the Tri-Vector triad — Mind, Muscle and Money — with zero shame and compounding momentum.',
  },
};

const PILLARS = [
  { key: 'mind', label: 'Mind', text: 'Deep work, literature and focus protocols.' },
  { key: 'muscle', label: 'Muscle', text: 'Progressive overload and recovery metrics.' },
  { key: 'money', label: 'Money', text: 'Business milestones and financial control.' },
] as const;

export function AuthLayout({ mode, step = 'credentials', children }: AuthLayoutProps) {
  const copy = COPY[mode];
  const isLogin = mode === 'login';

  const terminal: string[] = step === 'otp'
    ? [
        'INIT AUTH PIPELINE — v2.4.0 RELEASE',
        'TRANSMIT PROTOCOL: 6-DIGIT CLEARANCE CODE',
        'CHANNEL: EMAIL OTP [ENCRYPTED]',
        'AWAITING INPUT: ENTER THE CODE TO VERIFY',
      ]
    : [
        'INIT AUTH PIPELINE — v2.4.0 RELEASE',
        'CHECKING DEPENDENCIES: SUPABASE RLS [PASS]',
        'SECURE CHANNEL: TLS 1.3 [ENCRYPTED]',
        isLogin
          ? 'AWAITING INPUT: ENTER CREDENTIALS TO COMMENCE'
          : 'AWAITING INPUT: CREATE AN OPERATOR TO COMMENCE STEP 1',
      ];

  return (
    <div className={styles.shell}>
      {/* ── Top navigation ─────────────────────────────────────────────── */}
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <Link href="/" className={styles.brand} aria-label="M3 Triad home">
            <span className={styles.brandMark}>M3</span>
            <span className={styles.brandText}>
              <span className={styles.brandName}>Triad</span>
              <span className={styles.brandSub}>OS 2.4</span>
            </span>
          </Link>

          <span className={styles.brandStatus}>
            <span className={styles.statusDot} aria-hidden="true" />
            System ready // Secure gateway
          </span>

          <nav className={styles.topActions} aria-label="Account">
            <Link
              href="/auth/login"
              className={`button ${isLogin ? 'btn-primary' : 'btn-secondary'} ${styles.navBtn}`}
              aria-current={isLogin ? 'page' : undefined}
            >
              Sign in
            </Link>
            <Link
              href="/auth/register"
              className={`button ${!isLogin ? 'btn-primary' : 'btn-secondary'} ${styles.navBtn}`}
              aria-current={!isLogin ? 'page' : undefined}
            >
              Create account
            </Link>
          </nav>
        </div>
      </header>

      {/* ── Status strip ───────────────────────────────────────────────── */}
      <div className={styles.statusbar}>
        <div className={styles.statusbarInner}>
          <span className={`${styles.chip} ${styles.chipAccent}`}>
            <span className={styles.chipDot} aria-hidden="true" />
            {copy.code}
          </span>
          <span className={styles.chip}>Clearance: level 0 recruit</span>
          <span className={styles.statusRight}>
            Latency: 14ms // Node: edge // State: online
          </span>
        </div>
      </div>

      {/* ── Main ───────────────────────────────────────────────────────── */}
      <main className={styles.main}>
        <div className={styles.container}>
          <div className={styles.grid}>
            {/* Left: hero / context */}
            <aside className={styles.aside}>
              <span className={styles.eyebrow}>
                {step === 'otp' ? 'Verification required' : isLogin ? 'Returning operator' : 'New operator'}
              </span>

              <h1 className={styles.display}>
                {step === 'otp' ? (
                  <>
                    Check your <span className={styles.displayAccent}>inbox.</span>
                  </>
                ) : (
                  <>
                    {copy.titleA} <span className={styles.displayAccent}>{copy.titleB}</span>
                  </>
                )}
              </h1>

              <p className={styles.lead}>
                {step === 'otp'
                  ? 'We emailed you a 6-digit verification code. Enter it on the right to secure your account — no links, no redirects.'
                  : copy.lead}
              </p>

              <ul className={styles.pillars}>
                {PILLARS.map((pillar) => (
                  <li key={pillar.key} className={`${styles.pillar} ${styles[`pillar${cap(pillar.key)}`]}`}>
                    <span className={styles.pillarLabel}>
                      <span className={`${styles.pillarSwatch} ${styles[`swatch${cap(pillar.key)}`]}`} aria-hidden="true" />
                      {pillar.label}
                    </span>
                    <span className={styles.pillarText}>{pillar.text}</span>
                  </li>
                ))}
              </ul>

              <div className={styles.terminal}>
                <div className={styles.termBar}>
                  <span className={`${styles.dot} ${styles.dotRed}`} aria-hidden="true" />
                  <span className={`${styles.dot} ${styles.dotYellow}`} aria-hidden="true" />
                  <span className={`${styles.dot} ${styles.dotGreen}`} aria-hidden="true" />
                  <span className={styles.termTitle}>Terminal protocol // Auth</span>
                  <span className={styles.termTag}>Session: guest</span>
                </div>
                <div className={styles.termBody}>
                  {terminal.map((line, index) => (
                    <span key={line} className={styles.termLine}>
                      <span className={styles.termPrompt}>&gt;&nbsp;</span>
                      {line}
                      {index === terminal.length - 1 && <span className={styles.caret} aria-hidden="true" />}
                    </span>
                  ))}
                </div>
              </div>
            </aside>

            {/* Right: form panel (provided by the page) */}
            <div className={styles.panelCol}>{children}</div>
          </div>
        </div>
      </main>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span>© 2026 M3 Triad. All rights reserved.</span>
          <span className={styles.footerMid}>Pillars: Mind // Muscle // Money</span>
          <span>Encryption: Quantum-256</span>
        </div>
      </footer>
    </div>
  );
}

function cap(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default AuthLayout;
