// Seed — utilisateurs de démonstration (§6.2, §6.7).
// Mot de passe commun lu dans DEMO_PASSWORD (.env local), haché en Argon2id. Aucun mot de passe en dur.
// Chaque périmètre d'agence est EXPLICITE (UserAgencyScope) : aucun rôle n'implique « toutes agences ».
import type { RoleCode } from '@cecaw/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.ts';
import { hashPassword } from '../../src/password.ts';
import { AGENCIES, FIRST_NAMES, LAST_NAMES, REGIONS } from './reference-data.ts';
import { type Rng, pad, seedId } from './random.ts';

export interface SeedUser {
  employeeCode: string;
  role: RoleCode;
  agencyCode: string | null;
  scopeAgencyCodes: string[];
  supervisorCode: string | null;
}

export function buildUserPlan(): SeedUser[] {
  const users: SeedUser[] = [];
  const allAgencies = AGENCIES.map((a) => a.code);

  for (const r of REGIONS) {
    users.push({
      employeeCode: `RR-${r.code.slice(-2)}`,
      role: 'RESPONSABLE_REGIONAL',
      agencyCode: AGENCIES.find((a) => a.regionCode === r.code)!.code,
      scopeAgencyCodes: AGENCIES.filter((a) => a.regionCode === r.code).map((a) => a.code),
      supervisorCode: null,
    });
  }

  let agentNo = 0;
  for (const a of AGENCIES) {
    const n = a.code.slice(-2);
    const rr = `RR-${a.regionCode.slice(-2)}`;
    users.push({
      employeeCode: `CHF-${n}`,
      role: 'CHEF_AGENCE',
      agencyCode: a.code,
      scopeAgencyCodes: [a.code],
      supervisorCode: rr,
    });
    users.push({
      employeeCode: `SUP-${n}`,
      role: 'SUPERVISEUR',
      agencyCode: a.code,
      scopeAgencyCodes: [a.code],
      supervisorCode: `CHF-${n}`,
    });
    users.push({
      employeeCode: `REC-${n}`,
      role: 'RECOUVREMENT',
      agencyCode: a.code,
      scopeAgencyCodes: [a.code],
      supervisorCode: `CHF-${n}`,
    });
    for (let i = 0; i < a.fieldAgents; i++) {
      agentNo += 1;
      users.push({
        employeeCode: `AGT-${pad(agentNo, 3)}`,
        role: 'AGENT_TERRAIN',
        agencyCode: a.code,
        scopeAgencyCodes: [a.code],
        supervisorCode: `SUP-${n}`,
      });
    }
  }

  // Profils transverses : leur périmètre liste explicitement chaque agence.
  const transverse: [string, RoleCode][] = [
    ['CTL-01', 'CONTROLE_AUDIT'],
    ['CTL-02', 'CONTROLE_AUDIT'],
    ['DG-01', 'DIRECTION_GENERALE'],
    ['DG-02', 'DIRECTION_GENERALE'],
    ['ADF-01', 'ADMIN_FONCTIONNEL'],
    ['AIT-01', 'ADMIN_IT'],
  ];
  for (const [employeeCode, role] of transverse) {
    users.push({
      employeeCode,
      role,
      agencyCode: null,
      scopeAgencyCodes: allAgencies,
      supervisorCode: null,
    });
  }
  return users;
}

export async function seedUsers(
  prisma: PrismaClient,
  rng: Rng,
  demoPassword: string,
  scopeFrom: Date,
) {
  const plan = buildUserPlan();
  const passwordHash = await hashPassword(demoPassword);
  const roles = await prisma.role.findMany();
  const roleId = new Map(roles.map((r) => [r.code, r.id]));

  // 1) Comptes (sans hiérarchie), 2) hiérarchie, 3) rôles et périmètres.
  for (const u of plan) {
    const id = seedId('user', u.employeeCode);
    const firstName = rng.pick(FIRST_NAMES);
    const lastName = rng.pick(LAST_NAMES);
    await prisma.user.upsert({
      where: { employeeCode: u.employeeCode },
      create: {
        id,
        employeeCode: u.employeeCode,
        firstName,
        lastName,
        email: `${u.employeeCode.toLowerCase()}@demo.cecaw360.local`,
        phone: `+237 000 ${pad(rng.int(0, 999), 3)} ${pad(rng.int(0, 999), 3)}`,
        passwordHash,
        agencyId: u.agencyCode ? seedId('agency', u.agencyCode) : null,
        passwordChangedAt: scopeFrom,
      },
      // Relancer le seed réaligne le mot de passe sur DEMO_PASSWORD et déverrouille le compte.
      update: { passwordHash, active: true, failedLoginCount: 0, lockedUntil: null },
    });
  }
  for (const u of plan) {
    await prisma.user.update({
      where: { employeeCode: u.employeeCode },
      data: { supervisorId: u.supervisorCode ? seedId('user', u.supervisorCode) : null },
    });
  }
  await prisma.userRole.createMany({
    data: plan.map((u) => ({
      userId: seedId('user', u.employeeCode),
      roleId: roleId.get(u.role)!,
    })),
    skipDuplicates: true,
  });
  await prisma.userAgencyScope.createMany({
    data: plan.flatMap((u) =>
      u.scopeAgencyCodes.map((code) => ({
        id: seedId('scope', `${u.employeeCode}:${code}`),
        userId: seedId('user', u.employeeCode),
        agencyId: seedId('agency', code),
        validFrom: scopeFrom,
      })),
    ),
    skipDuplicates: true,
  });
  await prisma.$queryRaw`
    SELECT setval(
      'user_employee_code_seq',
      GREATEST(
        (SELECT last_value FROM user_employee_code_seq),
        COALESCE(MAX((substring("employeeCode" FROM '([0-9]+)$'))::bigint), 0),
        1
      ),
      (SELECT is_called FROM user_employee_code_seq)
        OR COALESCE(MAX((substring("employeeCode" FROM '([0-9]+)$'))::bigint), 0) > 0
    )
    FROM "User"
  `;
  return plan;
}
