'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRoles } from '@/features/admin/roles-api';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader, Loading, ErrorState } from '@/components/ui/states';
export default function RolesPage() {
  const roles = useRoles();
  const [q, setQ] = useState('');
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        title="Rôles et permissions"
        description="Profils métier validés et habilitations. Les modifications sont motivées, auditées et vérifiées à chaque requête."
      />
      <Input
        aria-label="Rechercher un rôle"
        placeholder="Rechercher un profil…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {roles.isPending ? (
        <Loading />
      ) : roles.isError ? (
        <ErrorState error={roles.error} />
      ) : (
        <Card className="overflow-x-auto">
          <div className="flex justify-between border-b p-4">
            <h2 className="font-semibold">Profils et habilitations</h2>
            <span className="text-xs">{roles.data.items.length} profils</span>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-cecaw-gray-100 text-xs uppercase">
              <tr>
                {['Profil', 'Permissions', 'Utilisateurs', ''].map((h) => (
                  <th key={h} className="p-4">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {roles.data.items
                .filter((r) => r.name.toLowerCase().includes(q.toLowerCase()))
                .map((r) => (
                  <tr key={r.code} className="border-t">
                    <td className="p-4 font-semibold text-cecaw-blue-900">{r.name}</td>
                    <td className="p-4">{r.permissionCount}</td>
                    <td className="p-4">{r.userCount}</td>
                    <td className="p-4">
                      <Link className="rounded-md border px-3 py-2" href={`/admin/roles/${r.code}`}>
                        {r.editable ? 'Modifier' : 'Consulter'}
                      </Link>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
