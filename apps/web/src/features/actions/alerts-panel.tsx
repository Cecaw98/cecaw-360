'use client';

import { KPI_STATUS_LABELS, formatDateTimeDouala } from '@cecaw/shared';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/states';
import { useAlerts } from './api';

/** Alertes calculées à la lecture sur le périmètre de l'utilisateur (§4.20, D-021). */
export function AlertsPanel() {
  const alerts = useAlerts();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Alertes</CardTitle>
      </CardHeader>
      <CardContent>
        {alerts.isPending ? (
          <Loading />
        ) : alerts.isError ? (
          <ErrorState error={alerts.error} />
        ) : (
          <>
            <ul className="grid gap-2 sm:grid-cols-2" aria-label="Alertes">
              {alerts.data.items.map((a) => {
                const body = (
                  <>
                    <span className="text-sm">{a.label}</span>
                    <span
                      className={`text-lg font-bold ${a.count ? 'text-status-danger' : 'text-cecaw-blue-900'}`}
                    >
                      {a.count === null ? KPI_STATUS_LABELS.DONNEES_NON_DISPONIBLES : a.count}
                    </span>
                  </>
                );
                const cls =
                  'border-cecaw-gray-300 flex items-center justify-between gap-2 rounded-md border px-3 py-2';
                return (
                  <li key={a.code}>
                    {a.link && a.count ? (
                      <Link href={a.link} className={`${cls} hover:bg-cecaw-blue-50`}>
                        {body}
                      </Link>
                    ) : (
                      <div className={cls}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="text-cecaw-gray-500 mt-2 text-xs">
              Calculées le {formatDateTimeDouala(alerts.data.computedAt)} sur votre périmètre.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
