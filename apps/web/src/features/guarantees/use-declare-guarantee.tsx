'use client';
import { grantedScope, type LoanRecord } from '@cecaw/shared';
import { GuaranteeForm, type GuaranteeFormKind, type GuaranteeFormPayload } from '@cecaw/ui';
import { useRef, useState } from 'react';
import { useSession } from '@/features/auth/use-session';
import { api } from '@/lib/api';

/** Contenu métier d'une saisie, sans son horodatage : deux essais identiques gardent la même clé. */
const essence = (body: GuaranteeFormPayload['body']) =>
  JSON.stringify({ ...body, recordedAtDevice: undefined });

/**
 * Déclaration web d'une garantie ou d'une caution (D-041). Saisie au bureau : sans GPS. La même
 * Idempotency-Key est réutilisée tant que la saisie ne change pas (nouvel essai sans doublon) ;
 * la confirmation n'est affichée qu'après la réponse du serveur.
 */
export function useDeclareGuarantee(onSaved: () => Promise<unknown>) {
  const { data: session } = useSession();
  const canDeclare = !!grantedScope(session?.user.permissions ?? [], 'guarantee', 'create');
  const [target, setTarget] = useState<{ kind: GuaranteeFormKind; loan: LoanRecord } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const pending = useRef<{ key: string; body: GuaranteeFormPayload['body'] } | null>(null);

  const open = (kind: GuaranteeFormKind) => (loan: LoanRecord) => {
    pending.current = null;
    setMessage(null);
    setTarget({ kind, loan });
  };

  const save = async (payload: GuaranteeFormPayload) => {
    if (!target) return;
    if (!pending.current || essence(pending.current.body) !== essence(payload.body))
      pending.current = { key: crypto.randomUUID(), body: payload.body };
    await api.request(
      `/loans/${target.loan.id}/${payload.kind === 'GUARANTEE' ? 'guarantees' : 'guarantors'}`,
      { method: 'POST', idempotencyKey: pending.current.key, body: pending.current.body },
    );
    pending.current = null;
    setTarget(null);
    setMessage(
      payload.kind === 'GUARANTEE'
        ? 'Garantie enregistrée par le serveur (déclaration terrain, non rapprochée).'
        : 'Caution enregistrée par le serveur (déclaration terrain, non rapprochée).',
    );
    await onSaved();
  };

  const form = target ? (
    <GuaranteeForm
      key={`${target.kind}:${target.loan.id}`}
      kind={target.kind}
      loanLabel={`Dossier ${target.loan.sourceLoanId}`}
      allowGps={false}
      onSave={save}
      onCancel={() => setTarget(null)}
    />
  ) : null;
  const status = message ? (
    <p role="status" className="rounded-md bg-cecaw-blue-50 px-3 py-2 text-sm">
      {message}
    </p>
  ) : null;

  return {
    onAddGuarantee: canDeclare ? open('GUARANTEE') : undefined,
    onAddGuarantor: canDeclare ? open('GUARANTOR') : undefined,
    form,
    status,
  };
}
