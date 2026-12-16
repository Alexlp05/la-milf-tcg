'use client';

import { ReactNode, createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import styles from './Feedback.module.css';

type ToastKind = 'success' | 'error' | 'info';
interface Toast { id: number; kind: ToastKind; message: string }

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Action destructive : bouton rouge, et le focus part sur « Annuler ». */
  danger?: boolean;
}

interface FeedbackApi {
  toast: Record<ToastKind, (message: string) => void>;
  /** Remplace window.confirm : résout true si le joueur confirme. */
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackApi | null>(null);

const TOAST_ICONS: Record<ToastKind, string> = { success: '✓', error: '!', info: '✦' };
const TOAST_DURATION: Record<ToastKind, number> = { success: 3000, info: 3000, error: 5000 };
const MAX_TOASTS = 3;

type PendingConfirm = ConfirmOptions & { resolve: (ok: boolean) => void };

/** Toasts et fenêtre de confirmation aux couleurs de l'app, à la place des alert()/confirm() du navigateur. */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const push = useCallback((kind: ToastKind, message: string) => {
    const id = ++nextId.current;
    setToasts((list) => [...list.slice(-(MAX_TOASTS - 1)), { id, kind, message }]);
    setTimeout(() => dismiss(id), TOAST_DURATION[kind]);
  }, [dismiss]);

  // La promesse en attente vit dans une ref : on la résout hors des mises à jour d'état.
  const pendingRef = useRef<PendingConfirm | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    pendingRef.current?.resolve(false); // une seule confirmation à la fois : la précédente vaut « Annuler »
    const next = { ...options, resolve };
    pendingRef.current = next;
    setPending(next);
  }), []);

  const settle = useCallback((ok: boolean) => {
    pendingRef.current?.resolve(ok);
    pendingRef.current = null;
    setPending(null);
  }, []);

  const api = useMemo<FeedbackApi>(() => ({
    toast: {
      success: (m) => push('success', m),
      error: (m) => push('error', m),
      info: (m) => push('info', m),
    },
    confirm,
  }), [push, confirm]);

  return (
    <FeedbackContext.Provider value={api}>
      {children}
      <div className={styles.toastStack} role="status" aria-live="polite">
        {toasts.map((t) => (
          <button key={t.id} type="button" className={`${styles.toast} ${styles[t.kind]}`} onClick={() => dismiss(t.id)}>
            <span className={styles.toastIcon} aria-hidden="true">{TOAST_ICONS[t.kind]}</span>
            {t.message}
          </button>
        ))}
      </div>
      {pending && <ConfirmDialog options={pending} onSettle={settle} />}
    </FeedbackContext.Provider>
  );
}

function ConfirmDialog({ options, onSettle }: { options: ConfirmOptions; onSettle: (ok: boolean) => void }) {
  const { title, message, confirmLabel = 'Confirmer', cancelLabel = 'Annuler', danger = false } = options;
  const titleId = useId();
  const messageId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    (danger ? cancelRef : confirmRef).current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onSettle(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [danger, onSettle]);

  return (
    <div className={styles.backdrop} onClick={() => onSettle(false)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        className={`${styles.dialog} surface-elevated`}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className={styles.dialogTitle}>{title}</h2>
        {message && <p id={messageId} className={styles.dialogMessage}>{message}</p>}
        <div className={styles.dialogActions}>
          <button ref={cancelRef} type="button" className="btn btn-secondary" onClick={() => onSettle(false)}>
            {cancelLabel}
          </button>
          <button ref={confirmRef} type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => onSettle(true)}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useFeedback(): FeedbackApi {
  const api = useContext(FeedbackContext);
  if (!api) throw new Error('useFeedback doit être utilisé sous <FeedbackProvider>');
  return api;
}
