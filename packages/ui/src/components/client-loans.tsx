import {
  formatDateDouala,
  formatDateTimeDouala,
  GUARANTEE_ORIGIN_LABELS,
  type GuaranteeRecord,
  type LoanRecord,
  type ClientPlaceInput,
} from '@cecaw/shared';
const PLACE_STATUS: Record<string, string> = {
  DECLARED: 'Déclaré',
  VISITED: 'Visité',
  VERIFIED: 'Vérifié',
  DISPUTED: 'Contesté',
  OBSOLETE: 'Obsolète',
};
export interface LocationTarget {
  ownerType: ClientPlaceInput['ownerType'];
  ownerId: string;
  label: string;
}
export function moneyText(value: string) {
  const [whole, decimal] = value.split('.');
  return `${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${decimal && /[1-9]/.test(decimal) ? ',' + decimal.padEnd(2, '0') : ''} FCFA`;
}
/** Origine d'une garantie ou caution (D-041) : une déclaration terrain n'est jamais bancaire. */
function OriginBadge({
  item,
}: {
  item: Pick<GuaranteeRecord, 'origin' | 'declaredAt' | 'declaredBy'>;
}) {
  if (item.origin === 'IMPORTED')
    return <p className="text-xs text-cecaw-gray-700">{GUARANTEE_ORIGIN_LABELS.IMPORTED}</p>;
  return (
    <p className="mt-1 rounded bg-cecaw-yellow-50 px-2 py-1 text-xs text-status-warning">
      {GUARANTEE_ORIGIN_LABELS.FIELD_DECLARED}
      {item.declaredBy ? ` · ${item.declaredBy}` : ''}
      {item.declaredAt ? ` · ${formatDateTimeDouala(item.declaredAt)}` : ''}
    </p>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-2xl font-bold leading-none text-cecaw-blue-900 hover:bg-cecaw-blue-50"
    >
      +
    </button>
  );
}

export function ClientLoans({
  loans,
  onLocate,
  loanHref,
  onAddGuarantee,
  onAddGuarantor,
}: {
  loans: LoanRecord[];
  onLocate?: (target: LocationTarget) => void;
  loanHref?: (id: string) => string;
  /** Affiche le bouton « + » des garanties (D-041) ; absent si l'utilisateur n'a pas le droit. */
  onAddGuarantee?: (loan: LoanRecord) => void;
  onAddGuarantor?: (loan: LoanRecord) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {loans.map((loan) => (
        <article
          key={loan.id}
          className="rounded-xl border border-cecaw-gray-300 bg-white p-4"
          aria-label={`Prêt ${loan.sourceLoanId}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-cecaw-blue-900">Dossier {loan.sourceLoanId}</h3>
              <p className="text-xs text-cecaw-gray-700">
                {loan.sourceSystem} · Situation au {formatDateDouala(loan.snapshotAt)}
              </p>
            </div>
            <span className="rounded-full bg-cecaw-blue-50 px-3 py-1 text-xs">
              {loan.loanStatus}
            </span>
          </div>
          {loanHref && (
            <a
              className="mt-3 inline-flex min-h-11 items-center text-sm text-cecaw-blue-900 underline"
              href={loanHref(loan.id)}
            >
              Consulter dans le suivi du portefeuille
            </a>
          )}
          <dl className="my-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-cecaw-gray-700">Encours de référence</dt>
              <dd className="font-semibold">{moneyText(loan.outstandingBalance)}</dd>
            </div>
            <div>
              <dt className="text-xs text-cecaw-gray-700">Retard dans la source</dt>
              <dd>{loan.daysPastDue} jour(s)</dd>
            </div>
          </dl>
          <div className="grid gap-3 md:grid-cols-2">
            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">Garanties</h4>
                {onAddGuarantee && (
                  <AddButton label="Ajouter une garantie" onClick={() => onAddGuarantee(loan)} />
                )}
              </div>
              {!loan.guarantees.length && (
                <p className="text-xs text-cecaw-gray-700">Aucune garantie enregistrée.</p>
              )}
              {loan.guarantees.map((g) => (
                <div key={g.id} className="mb-2 rounded-lg border p-3 text-sm">
                  <strong>
                    {g.reference} · {g.type}
                  </strong>
                  <OriginBadge item={g} />
                  {g.description && <p>{g.description}</p>}
                  {g.addressText && <p className="text-xs">Adresse : {g.addressText}</p>}
                  {g.locations.map((l) => (
                    <div key={l.id} className="mt-1 text-xs">
                      <p>
                        {l.addressText} ·{' '}
                        {l.latitude !== null && l.longitude !== null
                          ? `${l.latitude.toFixed(5)}, ${l.longitude.toFixed(5)}`
                          : 'Sans GPS'}
                      </p>
                      <p className="text-cecaw-gray-700">
                        Statut du lieu :{' '}
                        {PLACE_STATUS[l.verificationStatus] ?? l.verificationStatus}
                        {l.accuracyMeters !== null
                          ? ` · Précision GPS ${Math.round(l.accuracyMeters)} m`
                          : ''}
                      </p>
                      {l.latitude !== null && l.longitude !== null && (
                        <a
                          className="inline-flex min-h-11 items-center underline"
                          href={`https://www.openstreetmap.org/?mlat=${l.latitude}&mlon=${l.longitude}#map=17/${l.latitude}/${l.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Voir ce lieu sur la carte
                        </a>
                      )}
                    </div>
                  ))}
                  {onLocate && (
                    <button
                      type="button"
                      className="mt-2 min-h-11 text-sm font-semibold text-cecaw-blue-900 underline"
                      onClick={() =>
                        onLocate({
                          ownerType: 'GUARANTEE',
                          ownerId: g.id,
                          label: `Garantie ${g.reference}`,
                        })
                      }
                    >
                      Localiser cette garantie
                    </button>
                  )}
                </div>
              ))}
            </section>
            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">Cautions</h4>
                {onAddGuarantor && (
                  <AddButton label="Ajouter une caution" onClick={() => onAddGuarantor(loan)} />
                )}
              </div>
              {!loan.guarantors.length && (
                <p className="text-xs text-cecaw-gray-700">Aucune caution enregistrée.</p>
              )}
              {loan.guarantors.map((g) => (
                <div key={g.id} className="mb-2 rounded-lg border p-3 text-sm">
                  <strong>{g.name}</strong>
                  <p className="text-xs">
                    {g.reference} · {g.phone ?? 'Téléphone non renseigné'}
                  </p>
                  <OriginBadge item={g} />
                  {g.description && <p>{g.description}</p>}
                  {g.locations.map((l) => (
                    <div key={l.id} className="mt-1 text-xs">
                      <p>
                        {l.locationType === 'BUSINESS'
                          ? 'Activité'
                          : l.locationType === 'GUARANTOR_HOME'
                            ? 'Domicile'
                            : 'Autre lieu'}{' '}
                        : {l.addressText} ·{' '}
                        {l.latitude !== null && l.longitude !== null
                          ? `${l.latitude.toFixed(5)}, ${l.longitude.toFixed(5)}`
                          : 'Sans GPS'}
                      </p>
                      <p className="text-cecaw-gray-700">
                        Statut du lieu :{' '}
                        {PLACE_STATUS[l.verificationStatus] ?? l.verificationStatus}
                        {l.accuracyMeters !== null
                          ? ` · Précision GPS ${Math.round(l.accuracyMeters)} m`
                          : ''}
                      </p>
                      {l.latitude !== null && l.longitude !== null && (
                        <a
                          className="inline-flex min-h-11 items-center underline"
                          href={`https://www.openstreetmap.org/?mlat=${l.latitude}&mlon=${l.longitude}#map=17/${l.latitude}/${l.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Voir ce lieu sur la carte
                        </a>
                      )}
                    </div>
                  ))}
                  {onLocate && (
                    <button
                      type="button"
                      className="mt-2 min-h-11 text-sm font-semibold text-cecaw-blue-900 underline"
                      onClick={() =>
                        onLocate({
                          ownerType: 'GUARANTOR',
                          ownerId: g.id,
                          label: `Caution ${g.name}`,
                        })
                      }
                    >
                      Localiser cette caution
                    </button>
                  )}
                </div>
              ))}
            </section>
          </div>
        </article>
      ))}
      {!loans.length && (
        <p className="rounded-lg border bg-white p-4 text-sm">
          Aucun dossier de prêt disponible dans le référentiel autorisé.
        </p>
      )}
    </div>
  );
}
