'use client';

import { ROLE_LABELS } from '@cecaw/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { useAdminUsers } from '@/features/admin/api';
import { CreateUserForm } from '@/features/admin/create-user-form';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';

export default function AdminUsersPage() {
  const { data: session } = useSession();
  const canManage = can(session?.user.permissions ?? [], 'user', 'manage');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const users = useAdminUsers({ q, status, page, pageSize: 25 });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        title="Utilisateurs"
        description="Comptes dont tout le périmètre est inclus dans le vôtre. Chaque modification est motivée et journalisée."
        actions={
          canManage && !creating ? (
            <Button onClick={() => setCreating(true)}>Nouveau compte</Button>
          ) : undefined
        }
      />
      {creating && <CreateUserForm onClose={() => setCreating(false)} />}
      <div className="grid gap-3 md:grid-cols-3">
        <Input
          className="md:col-span-2"
          placeholder="Code, nom, téléphone, rôle ou agence…"
          aria-label="Rechercher un utilisateur"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <Select
          aria-label="Statut du compte"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tous les comptes</option>
          <option value="ACTIVE">Actifs</option>
          <option value="INACTIVE">Désactivés</option>
        </Select>
      </div>
      {users.isPending ? (
        <Loading />
      ) : users.isError ? (
        <ErrorState error={users.error} />
      ) : users.data.items.length === 0 ? (
        <EmptyState>Aucun compte.</EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-cecaw-gray-700 bg-cecaw-gray-100 text-xs uppercase">
              <tr>
                <th className="px-4 py-2">Matricule</th>
                <th className="px-4 py-2">Nom</th>
                <th className="px-4 py-2">Téléphone</th>
                <th className="px-4 py-2">Rôles</th>
                <th className="px-4 py-2">Agence</th>
                <th className="px-4 py-2">Périmètre</th>
                <th className="px-4 py-2">Statut</th>
                <th className="px-4 py-2">Créé le</th>
                <th className="px-4 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {users.data.items.map((u) => (
                <tr key={u.id} className="border-cecaw-gray-100 border-t">
                  <td className="px-4 py-2">
                    <Link
                      href={`/admin/users/${u.id}`}
                      className="text-cecaw-blue-700 font-medium hover:underline"
                    >
                      {u.employeeCode}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    {u.lastName} {u.firstName}
                  </td>
                  <td className="px-4 py-2">{u.phone ?? '—'}</td>
                  <td className="px-4 py-2">{u.roles.map((r) => ROLE_LABELS[r]).join(', ')}</td>
                  <td className="px-4 py-2">{u.agency?.code ?? 'Transverse'}</td>
                  <td className="px-4 py-2 text-xs">
                    {u.scopeAgencies.map((a) => a.code).join(', ')}
                  </td>
                  <td className="px-4 py-2">
                    <Badge tone={u.active ? 'success' : 'neutral'}>
                      {u.active ? 'Actif' : 'Désactivé'}
                    </Badge>
                  </td>
                  <td className="px-4 py-2 text-xs">
                    {new Date(u.createdAt).toLocaleDateString('fr-FR', {
                      timeZone: 'Africa/Douala',
                    })}
                  </td>
                  <td className="px-4 py-2">
                    <Link className="rounded-md border px-3 py-2" href={`/admin/users/${u.id}`}>
                      {u.manageable ? 'Modifier' : 'Consulter'}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {users.data && (
        <Pagination
          page={page}
          pageSize={users.data.pageSize}
          total={users.data.total}
          onPage={setPage}
        />
      )}
    </div>
  );
}
