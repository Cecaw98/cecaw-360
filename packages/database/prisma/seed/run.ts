// Exécution du seed de démonstration (réutilisée par la CLI et par les tests d'intégration).
import { createPrismaClient } from '../../src/index.ts';
import { requireEnv } from '../../src/env.ts';
import { type ClientVolumes, seedClients } from './clients.ts';
import { type MissionVolumes, seedMissionTypes, seedMissions } from './missions.ts';
import { seedFormTemplates, seedReports } from './reports.ts';
import {
  seedKpiDefinitions,
  seedOrganization,
  seedSecurity,
  seedThresholds,
} from './organization.ts';
import { Rng, addDays, anchorDate } from './random.ts';
import { seedUsers } from './users.ts';
import { seedVerifications } from './verifications.ts';
import { seedActions } from './actions.ts';
import { seedRecovery } from './recovery.ts';

export const SEED_PROFILES: Record<
  'full' | 'small',
  ClientVolumes & MissionVolumes & { historyDays: number }
> = {
  full: {
    clients: 600,
    prospects: 250,
    historyDays: 183,
    perAgentPerDay: 2,
    perRecoveryPerDay: 1,
    futureDays: 14,
  },
  small: {
    // 150 clients au moins : le jeu de recouvrement exact (120 débiteurs, D-006) s'y applique aussi.
    clients: 150,
    prospects: 25,
    historyDays: 60,
    perAgentPerDay: 1,
    perRecoveryPerDay: 0.6,
    futureDays: 7,
  },
};

export async function runSeed(options: {
  url: string;
  profile: 'full' | 'small';
  quiet?: boolean;
  /** 'today' ignore DEMO_ANCHOR_DATE (bases de test) ; 'env' par défaut (DEMO). */
  anchor?: 'env' | 'today';
}) {
  const prisma = createPrismaClient(options.url);
  const log = (msg: string) => {
    if (!options.quiet) console.log(msg);
  };
  try {
    const profile = SEED_PROFILES[options.profile];
    const rng = new Rng(Number(process.env.SEED_RANDOM ?? 360));
    const anchor = options.anchor === 'today' ? anchorDate(null) : anchorDate();
    const historyStart = addDays(anchor, -profile.historyDays);
    log(
      `Ancre ${anchor.toISOString().slice(0, 10)} — historique depuis ${historyStart.toISOString().slice(0, 10)} (profil ${options.profile}).`,
    );

    await seedOrganization(prisma);
    await seedSecurity(prisma);
    await seedThresholds(prisma);
    await seedKpiDefinitions(prisma);
    log('✔ Organisation, rôles, permissions et seuils provisoires.');

    const plan = await seedUsers(prisma, rng, requireEnv('DEMO_PASSWORD'), historyStart);
    log(`✔ ${plan.length} utilisateurs de démonstration.`);

    const c = await seedClients(prisma, rng, plan, profile, anchor, historyStart);
    log(`✔ ${c.clients} clients, ${c.prospects} prospects, ${c.locations} lieux.`);

    await seedMissionTypes(prisma);
    await seedFormTemplates(prisma);
    const m = await seedMissions(prisma, rng, plan, anchor, historyStart, profile);
    log(
      m.skipped
        ? '• Missions déjà générées (réinitialiser la base pour les régénérer).'
        : `✔ ${m.missions} missions, ${m.assignments} affectations, ${m.history} changements de statut.`,
    );

    // Étape 3 : générateur aléatoire dédié, pour ne pas décaler les données des étapes précédentes.
    const r = await seedReports(
      prisma,
      new Rng(Number(process.env.SEED_RANDOM ?? 360) + 3),
      anchor,
      {
        evidenceDays: options.profile === 'full' ? 45 : 15,
      },
    );
    log(
      r.skipped
        ? '• Visites et rapports déjà générés.'
        : `✔ ${r.visits} visites, ${r.reports} rapports (dont ${r.inProgress} brouillons en cours), ${r.addenda} addenda, ${r.evidence} photos fictives.`,
    );

    // Étape 4 (lot 4.1) : générateur dédié, sans décaler les données précédentes.
    const v = await seedVerifications(
      prisma,
      new Rng(Number(process.env.SEED_RANDOM ?? 360) + 4),
      anchor,
      {
        rate: options.profile === 'full' ? 0.05 : 0.08,
        pending: options.profile === 'full' ? 8 : 3,
      },
    );
    log(
      v.skipped
        ? '• Contre-vérifications déjà générées.'
        : `✔ ${v.submitted} contre-vérifications réalisées, ${v.pending} à réaliser.`,
    );

    // Étape 4 (lot 4.3) : portefeuille de recouvrement, jeu pédagogique exact, promesses.
    const rec = await seedRecovery(
      prisma,
      new Rng(Number(process.env.SEED_RANDOM ?? 360) + 6),
      anchor,
      { evidenceDays: options.profile === 'full' ? 45 : 15 },
    );
    log(
      rec.skipped
        ? '• Portefeuille de recouvrement déjà généré.'
        : `✔ Recouvrement : snapshot du ${rec.snapshotDate}, ${rec.debtors} débiteurs, ${rec.loans} crédits, ${rec.snapshots} lignes de snapshot, ${rec.generatedVisits} visites complémentaires, ${rec.promises} promesses (dont ${rec.verifiedPromises} vérifiées).`,
    );

    // Étape 4 (lot 4.2) : actions de suivi, générateur dédié.
    const act = await seedActions(
      prisma,
      new Rng(Number(process.env.SEED_RANDOM ?? 360) + 5),
      anchor,
    );
    log(
      act.skipped
        ? '• Actions de suivi déjà générées.'
        : `✔ ${act.actions} actions de suivi (dont ${act.corrective} correctives, ${act.overdue} échues), ${act.notifications} notifications.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}
