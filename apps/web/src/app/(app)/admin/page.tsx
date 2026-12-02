'use client';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/states';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
export default function AdministrationPage() {
  const { data } = useSession();
  const p = data?.user.permissions ?? [];
  const sections = [
    {
      title: 'Agences',
      text: 'Créer une agence, son rattachement régional et ses accès.',
      href: '/admin/agencies',
      show: p.includes('agency:manage:GLOBAL'),
    },
    {
      title: 'Rôles et permissions',
      text: 'Matrice d’habilitations par profil, avec motif et journalisation.',
      href: '/admin/roles',
      show: can(p, 'role', 'read'),
    },
    {
      title: 'Utilisateurs et habilitations',
      text: 'Comptes, rôles, agences autorisées et révocation des accès.',
      href: '/admin/users',
      show: can(p, 'user', 'read'),
    },
    {
      title: 'Configurations',
      text: 'Seuils GPS, délais de rapport, alertes et détection des missions redondantes.',
      href: '/admin/configurations',
      show: can(p, 'threshold', 'read'),
    },
    {
      title: 'Tableau de bord du projet',
      text: 'Tâches de réalisation : à faire, en cours, à valider, bloqué et terminé.',
      href: '/admin/project',
      show: can(p, 'project', 'read'),
    },
    {
      title: 'Suivi des missions',
      text: 'Missions par statut, avec accès aux actions autorisées sur chaque mission.',
      href: '/missions/kanban',
      show: can(p, 'mission', 'read'),
    },
    {
      title: 'Imports',
      text: 'Vérifier et importer les référentiels autorisés.',
      href: '/imports',
      show: can(p, 'import', 'read'),
    },
    {
      title: 'Journal d’audit',
      text: 'Consulter les opérations et leur traçabilité.',
      href: '/audit',
      show: can(p, 'audit', 'read'),
    },
  ];
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <PageHeader
        title="Administration"
        description="Configuration et suivi du projet selon vos habilitations."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {sections
          .filter((s) => s.show)
          .map((s) => (
            <Card key={s.href} className="p-5">
              <h2 className="text-cecaw-blue-900 font-semibold">
                <Link className="underline" href={s.href}>
                  {s.title}
                </Link>
              </h2>
              <p className="mt-2 text-sm text-cecaw-gray-700">{s.text}</p>
            </Card>
          ))}
      </div>
    </div>
  );
}
