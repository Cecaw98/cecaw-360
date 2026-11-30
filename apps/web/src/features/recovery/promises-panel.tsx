'use client';

import {
  ApiClientError,
  PROMISE_STATUSES,
  PROMISE_STATUS_LABELS,
  PROMISE_VERIFICATION_OUTCOMES,
  type PromiseView,
  doualaDayKey,
} from '@cecaw/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Select, Textarea } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading } from '@/components/ui/states';
import { PROMISE_TONE, formatMoney, usePromises, useVerifyPromise } from './api';

const OUTCOME_LABELS: Record<string, string> = {
  HONORED: 'Honorée',
  PARTIALLY_HONORED: 'Partiellement honorée',
  NOT_HONORED: 'Non honorée',
  DISPUTED: 'Contestée',
};

function VerifyDialog({ promise, onClose }: { promise: PromiseView; onClose: () => void }) {
  const verify = useVerifyPromise(promise.id);
  const [outcome, setOutcome] = useState('HONORED');
  const [amount, setAmount] = useState(promise.declaredAmount.replace(/\.00$/, ''));
  const [day, setDay] = useState(doualaDayKey(new Date()));
  const [source, setSource] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      open
      title={`Vérifier la promesse ${promise.reference}`}
      confirmLabel="Enregistrer la vérification"
      busy={verify.isPending}
      onCancel={onClose}
      onConfirm={() => {
        setError(null);
        if (source.trim().length < 3)
          return setError('La source de vérification est obligatoire (référence du relevé).');
        verify.mutate(
          {
            outcome,
            verifiedPaymentAmount: amount.trim(),
            verifiedAt: day,
            verificationSource: source.trim(),
            ...(comment.trim() ? { comment: comment.trim() } : {}),
          },
          {
            onSuccess: onClose,
            onError: (e) =>
              setError(e instanceof ApiClientError ? e.message : 'Vérification impossible.'),
          },
        );
      }}
    >
      <p className="text-cecaw-gray-700 text-xs">
        Montant promis : {formatMoney(promise.declaredAmount)}, le{' '}
        {promise.promisedDate.split('-').reverse().join('/')}. Une promesse n’est jamais un paiement
        : indiquez ce qui est constaté sur la source de référence.
      </p>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pv-outcome">Résultat constaté</Label>
        <Select id="pv-outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          {PROMISE_VERIFICATION_OUTCOMES.map((o) => (
            <option key={o} value={o}>
              {OUTCOME_LABELS[o]}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pv-amount">Montant constaté (FCFA)</Label>
          <Input id="pv-amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pv-day">Date du paiement constaté</Label>
          <Input id="pv-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pv-source">Source (référence du relevé)</Label>
        <Input id="pv-source" value={source} onChange={(e) => setSource(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pv-comment">Commentaire</Label>
        <Textarea id="pv-comment" value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
    </ConfirmDialog>
  );
}

/** Promesses de paiement du périmètre (§4.23) : « À VÉRIFIER » tant qu'un tiers n'a pas vérifié. */
export function PromisesPanel({
  agencyId,
  initialStatus,
}: {
  agencyId?: string;
  initialStatus?: string;
}) {
  const [status, setStatus] = useState(initialStatus ?? '');
  const [page, setPage] = useState(1);
  const [verifying, setVerifying] = useState<PromiseView | null>(null);
  const list = usePromises({ status, agencyId, page, pageSize: 25 });

  return (
    <div className="flex flex-col gap-3">
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Select
          aria-label="Statut de la promesse"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tous statuts</option>
          {PROMISE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PROMISE_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <p className="text-cecaw-gray-700 text-xs md:col-span-2">
          Une promesse n’est jamais un paiement. Sans rapprochement avec un paiement de référence,
          une promesse échue reste « À VÉRIFIER ». La vérification est faite par un tiers habilité,
          avec une source.
        </p>
      </Card>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} />
      ) : list.data.items.length === 0 ? (
        <EmptyState>Aucune promesse ne correspond.</EmptyState>
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Promesses de paiement</caption>
              <thead className="bg-cecaw-gray-100 text-cecaw-gray-700 text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Promesse</th>
                  <th className="px-3 py-2">Débiteur</th>
                  <th className="px-3 py-2">Montant promis</th>
                  <th className="px-3 py-2">Date promise</th>
                  <th className="px-3 py-2">Statut</th>
                  <th className="px-3 py-2">Vérification</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((p) => (
                  <tr key={p.id} className="border-cecaw-gray-100 border-t align-top">
                    <td className="px-3 py-2">
                      <span className="font-mono text-xs">{p.reference}</span>
                      <div className="text-xs">
                        <Link href={`/missions/${p.mission.id}`} className="text-cecaw-blue-700">
                          {p.mission.reference}
                        </Link>{' '}
                        · {p.recordedBy.name}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {p.debtor.displayName}
                      <div className="text-cecaw-gray-700 text-xs">
                        {p.agency.name}
                        {p.loan ? ` · ${p.loan.sourceLoanId}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatMoney(p.declaredAmount)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {p.promisedDate.split('-').reverse().join('/')}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={PROMISE_TONE[p.status]}>{PROMISE_STATUS_LABELS[p.status]}</Badge>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {p.verifiedAt ? (
                        <>
                          {formatMoney(p.verifiedPaymentAmount ?? '0')} le{' '}
                          {p.verifiedAt.split('-').reverse().join('/')}
                          <div className="text-cecaw-gray-700">
                            {p.verifiedBy?.name} · {p.verificationSource}
                          </div>
                        </>
                      ) : p.allowedActions.includes('verify') ? (
                        <Button size="sm" variant="secondary" onClick={() => setVerifying(p)}>
                          Vérifier
                        </Button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination
            page={list.data.page}
            pageSize={list.data.pageSize}
            total={list.data.total}
            onPage={setPage}
          />
        </>
      )}
      {verifying && <VerifyDialog promise={verifying} onClose={() => setVerifying(null)} />}
    </div>
  );
}
