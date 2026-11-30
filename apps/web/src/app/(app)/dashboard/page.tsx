'use client';

import { ROLE_LABELS } from '@cecaw/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertsPanel } from '@/features/actions/alerts-panel';
import { useSession } from '@/features/auth/use-session';
import { DirectionDashboard } from '@/features/dashboards/direction-dashboard';
import { can } from '@/lib/permissions';

/**
 * Accueil : tableau de bord Direction (§4.30) pour les profils habilités à consulter les
 * tableaux de bord ; sinon, périmètre, habilitations et alertes de l'utilisateur.
 */
export default function DashboardPage() {
  const { data: session } = useSession();
  if (!session) return null;
  const { user } = session;
  const withDashboard = can(user.permissions, 'dashboard', 'read');

  return (
    <div className={`mx-auto flex flex-col gap-6 ${withDashboard ? 'max-w-7xl' : 'max-w-5xl'}`}>
      <div>
        <h1 className="text-cecaw-blue-900 text-2xl font-bold">
          {withDashboard ? 'Tableau de bord' : `Bienvenue, ${user.firstName}`}
        </h1>
        <p className="text-cecaw-gray-700 text-sm">
          {user.firstName} {user.lastName} · {user.roles.map((r) => ROLE_LABELS[r]).join(', ')} —
          matricule {user.employeeCode}
        </p>
      </div>

      {withDashboard ? (
        <DirectionDashboard />
      ) : (
        <>
          <AlertsPanel />
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Votre périmètre d’agences</CardTitle>
              </CardHeader>
              <CardContent>
                {user.agencyScope.length === 0 ? (
                  <p className="text-cecaw-gray-700 text-sm">
                    Aucune agence n’est rattachée à votre compte.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-1 text-sm">
                    {user.agencyScope.map((a) => (
                      <li key={a.id} className="flex justify-between">
                        <span>{a.name}</span>
                        <span className="text-cecaw-gray-500 font-mono text-xs">{a.code}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-cecaw-gray-500 mt-3 text-xs">
                  Vos accès sont limités à ces agences, pour les listes comme pour les indicateurs
                  et les exports.
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Vos habilitations</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm">{user.permissions.length} permissions actives.</p>
                <p className="text-cecaw-gray-500 mt-2 text-xs">
                  Les droits sont vérifiés par le serveur à chaque requête, objet par objet.
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
