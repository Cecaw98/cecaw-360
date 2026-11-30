'use client';

import {
  ACTION_STATUS_LABELS,
  ACTION_TYPE_LABELS,
  type MissionDetail,
  formatDateTimeDouala,
  grantedScope,
} from '@cecaw/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import { ACTION_STATUS_TONE, useActions } from './api';
import { CreateActionDialog } from './create-action-dialog';

/** Actions consécutives à la mission (F-016) et création d'une nouvelle action. */
export function MissionFollowUp({ mission }: { mission: MissionDetail }) {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const perms = session?.user.permissions ?? [];
  const readable = can(perms, 'action', 'read');
  const actions = useActions({ missionId: readable ? mission.id : undefined, pageSize: 20 });
  if (!session || !readable) return null;
  const canCreate = can(perms, 'action', 'create');
  const ownOnly = grantedScope(perms, 'action', 'create') === 'OWN';
  const items = actions.data?.items ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Actions à suivre</CardTitle>
        {canCreate && (
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            Créer une action
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-cecaw-gray-700 text-sm">Aucune action pour cette mission.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {items.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/actions/${a.id}`} className="text-cecaw-blue-700 underline">
                  {a.reference} — {ACTION_TYPE_LABELS[a.actionType]}
                </Link>
                <span className="flex items-center gap-2">
                  <span className="text-cecaw-gray-700 text-xs">
                    {a.assignedTo.name} · {formatDateTimeDouala(a.dueAt)}
                  </span>
                  <Badge tone={ACTION_STATUS_TONE[a.status]}>
                    {ACTION_STATUS_LABELS[a.status]}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {canCreate && (
        <CreateActionDialog
          open={open}
          onClose={() => setOpen(false)}
          agencyId={mission.agency.id}
          origin={{ missionId: mission.id }}
          title={`Nouvelle action — ${mission.reference}`}
          {...(ownOnly ? { defaultAssigneeId: session.user.id } : {})}
        />
      )}
    </Card>
  );
}
