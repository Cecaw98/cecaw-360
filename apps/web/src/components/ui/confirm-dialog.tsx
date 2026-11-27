'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './button';

/** Boîte de confirmation des actions sensibles (§2.7), basée sur l'élément natif <dialog>. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  busy = false,
  tone = 'primary',
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  tone?: 'primary' | 'danger';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-full max-w-lg rounded-lg p-0 shadow-xl backdrop:bg-black/40"
      aria-labelledby="confirm-title"
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm();
        }}
        className="flex flex-col gap-4 p-5"
      >
        <h2 id="confirm-title" className="text-cecaw-blue-900 text-lg font-semibold">
          {title}
        </h2>
        <div className="flex flex-col gap-3 text-sm">{children}</div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            Annuler
          </Button>
          <Button
            type="submit"
            disabled={busy}
            className={tone === 'danger' ? 'bg-status-danger hover:bg-status-danger/90' : undefined}
          >
            {busy ? 'Traitement…' : confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
