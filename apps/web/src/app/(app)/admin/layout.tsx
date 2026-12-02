'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import { Alert } from '@/components/ui/alert';
export default function AdministrationLayout({ children }: { children: ReactNode }) {
  const { data } = useSession();
  const path = usePathname();
  const permissions = data?.user.permissions ?? [];
  if (!can(permissions, 'role', 'read'))
    return <Alert tone="danger">Accès réservé à l’administration.</Alert>;
  const links = [
    {
      href: '/admin/agencies',
      label: 'Agences',
      show: permissions.includes('agency:manage:GLOBAL'),
    },
    { href: '/admin', label: 'Administration', show: true },
    { href: '/admin/roles', label: 'Rôles et permissions', show: can(permissions, 'role', 'read') },
    {
      href: '/admin/users',
      label: 'Utilisateurs et habilitations',
      show: can(permissions, 'user', 'read'),
    },
    {
      href: '/admin/configurations',
      label: 'Configurations',
      show: can(permissions, 'threshold', 'read'),
    },
    {
      href: '/admin/project',
      label: 'Tableau de bord du projet',
      show: can(permissions, 'project', 'read'),
    },
    {
      href: '/missions/kanban',
      label: 'Suivi des missions',
      show: can(permissions, 'mission', 'read'),
    },
  ];
  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Administration" className="flex flex-wrap gap-2 border-b pb-3">
        {links
          .filter((l) => l.show)
          .map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={path === l.href ? 'page' : undefined}
              className={`rounded-md px-3 py-2 text-sm ${path === l.href ? 'bg-cecaw-blue-900 text-white' : 'border text-cecaw-blue-900'}`}
            >
              {l.label}
            </Link>
          ))}
      </nav>
      {children}
    </div>
  );
}
