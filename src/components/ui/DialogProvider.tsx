'use client';

/**
 * App-wide in-app dialogs.
 *
 * Native `window.confirm` / `alert` popups look foreign in the M3 Triad shell,
 * cannot be styled and block the whole browser. This provider renders the same
 * questions as a styled modal and resolves a promise when the user answers.
 *
 *   const { confirm, alert } = useDialogs();
 *   if (!(await confirm({ title: 'Delete task?', tone: 'danger' }))) return;
 */

import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from 'react';
import styles from './DialogProvider.module.css';

export type DialogTone = 'default' | 'danger' | 'success';

export interface DialogOptions {
  title: string;
  message?: ReactNode;
  eyebrow?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
}

interface AlertOptions extends Omit<DialogOptions, 'cancelLabel'> {
  cancelLabel?: never;
}

interface DialogState {
  kind: 'confirm' | 'alert';
  options: DialogOptions;
  resolve: (value: boolean) => void;
}

interface DialogApi {
  confirm: (options: DialogOptions) => Promise<boolean>;
  alert: (options: AlertOptions) => Promise<void>;
}

const DialogContext = createContext<DialogApi | null>(null);

const TONE_ICON: Record<DialogTone, string> = {
  default: '?',
  danger: '!',
  success: '✓',
};

const TONE_EYEBROW: Record<DialogTone, string> = {
  default: 'Confirm action',
  danger: 'Careful',
  success: 'Done',
};

export function DialogProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);

  const confirm = useCallback((options: DialogOptions) => (
    new Promise<boolean>(resolve => {
      setDialog(current => {
        current?.resolve(false);
        return { kind: 'confirm', options, resolve };
      });
    })
  ), []);

  const alert = useCallback((options: AlertOptions) => (
    new Promise<void>(resolve => {
      setDialog(current => {
        current?.resolve(false);
        return { kind: 'alert', options, resolve: () => resolve() };
      });
    })
  ), []);

  const close = useCallback((answer: boolean) => {
    setDialog(current => {
      current?.resolve(answer);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const timer = window.setTimeout(() => confirmButtonRef.current?.focus(), 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [dialog, close]);

  const tone = dialog?.options.tone ?? 'default';
  const isConfirm = dialog?.kind === 'confirm';

  return (
    <DialogContext.Provider value={{ confirm, alert }}>
      {children}

      {dialog && (
        <div
          className={styles.overlay}
          onMouseDown={event => {
            if (event.target === event.currentTarget) close(false);
          }}
        >
          <div
            className={`${styles.panel} ${styles[`tone_${tone}`]}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="m3-dialog-title"
            aria-describedby={dialog.options.message ? 'm3-dialog-message' : undefined}
          >
            <div className={styles.accentBar} aria-hidden />

            <header className={styles.header}>
              <span className={styles.icon} aria-hidden>
                {TONE_ICON[tone]}
              </span>
              <div className={styles.heading}>
                <span className={styles.eyebrow}>
                  {dialog.options.eyebrow ?? TONE_EYEBROW[tone]}
                </span>
                <h2 className={styles.title} id="m3-dialog-title">
                  {dialog.options.title}
                </h2>
              </div>
            </header>

            {dialog.options.message && (
              <div className={styles.body} id="m3-dialog-message">
                {dialog.options.message}
              </div>
            )}

            <footer className={styles.footer}>
              {isConfirm && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => close(false)}
                >
                  {dialog.options.cancelLabel ?? 'Cancel'}
                </button>
              )}
              <button
                ref={confirmButtonRef}
                type="button"
                className={tone === 'danger' ? 'btn-destructive' : 'btn-primary'}
                onClick={() => close(true)}
              >
                {dialog.options.confirmLabel ?? (isConfirm ? 'Confirm' : 'Okay')}
              </button>
            </footer>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}

export function useDialogs(): DialogApi {
  const context = useContext(DialogContext);
  if (!context) {
    throw new Error('useDialogs must be used within DialogProvider');
  }
  return context;
}
