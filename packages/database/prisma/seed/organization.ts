// Seed — organisation (régions, agences, zones), sécurité (rôles, permissions) et seuils.
import {
  ROLE_CODES,
  ROLE_LABELS,
  KPI_DEFINITIONS,
  ROLE_PERMISSIONS,
  THRESHOLDS,
  THRESHOLD_CODES,
  allPermissionCodes,
  parsePermission,
} from '@cecaw/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.ts';
import { AGENCIES, REGIONS } from './reference-data.ts';
import { seedId } from './random.ts';

export async function seedOrganization(prisma: PrismaClient) {
  for (const r of REGIONS) {
    await prisma.region.upsert({
      where: { code: r.code },
      create: { id: seedId('region', r.code), code: r.code, name: r.name },
      update: { name: r.name, active: true },
    });
  }
  const regions = await prisma.region.findMany();
  const regionId = new Map(regions.map((r) => [r.code, r.id]));

  for (const a of AGENCIES) {
    const data = {
      name: a.name,
      regionId: regionId.get(a.regionCode)!,
      city: a.city,
      address: `${a.neighborhoods[0]}, ${a.city} (adresse fictive)`,
      latitude: a.latitude,
      longitude: a.longitude,
      active: true,
    };
    await prisma.agency.upsert({
      where: { code: a.code },
      create: { id: seedId('agency', a.code), code: a.code, ...data },
      update: data,
    });
    const agencyId = seedId('agency', a.code);
    for (const [i, label] of ['Nord', 'Sud'].entries()) {
      const code = `ZN-${a.code}-${i + 1}`;
      await prisma.zone.upsert({
        where: { code },
        create: {
          id: seedId('zone', code),
          code,
          name: `Zone ${label} — ${a.city}`,
          agencyId,
          description: `Zone commerciale fictive (${a.neighborhoods.slice(i * 2, i * 2 + 3).join(', ')})`,
        },
        update: {},
      });
    }
  }
  await prisma.$queryRaw`
    SELECT setval(
      'agency_code_seq',
      GREATEST(
        (SELECT last_value FROM agency_code_seq),
        COALESCE(MAX((substring(code FROM '^AG-([0-9]+)$'))::bigint), 0),
        1
      ),
      (SELECT is_called FROM agency_code_seq)
        OR COALESCE(MAX((substring(code FROM '^AG-([0-9]+)$'))::bigint), 0) > 0
    )
    FROM "Agency"
  `;
}

export async function seedSecurity(prisma: PrismaClient) {
  for (const code of allPermissionCodes()) {
    const { resource, action, scope } = parsePermission(code);
    await prisma.permission.upsert({
      where: { code },
      create: { id: seedId('permission', code), code, resource, action, scope },
      update: {},
    });
  }
  const permissions = await prisma.permission.findMany();
  const permissionId = new Map(permissions.map((p) => [p.code, p.id]));

  for (const role of ROLE_CODES) {
    const r = await prisma.role.upsert({
      where: { code: role },
      create: { id: seedId('role', role), code: role, name: ROLE_LABELS[role] },
      update: { name: ROLE_LABELS[role] },
    });
    // La matrice de @cecaw/shared fait foi : on aligne exactement les liaisons du rôle.
    const wanted = new Set(ROLE_PERMISSIONS[role].map((c) => permissionId.get(c)!));
    await prisma.rolePermission.deleteMany({
      where: { roleId: r.id, permissionId: { notIn: [...wanted] } },
    });
    await prisma.rolePermission.createMany({
      data: [...wanted].map((permissionId) => ({ roleId: r.id, permissionId })),
      skipDuplicates: true,
    });
  }
}

export async function seedThresholds(prisma: PrismaClient) {
  for (const code of THRESHOLD_CODES) {
    await prisma.thresholdSetting.upsert({
      where: { code },
      create: {
        id: seedId('threshold', code),
        code,
        value: THRESHOLDS[code].defaultValue,
        provisional: true,
      },
      update: {},
    });
  }
}

/** Définitions K01 à K10 (packages/shared) recopiées en base à titre de référentiel affichable. */
export async function seedKpiDefinitions(prisma: PrismaClient) {
  for (const k of Object.values(KPI_DEFINITIONS)) {
    const data = {
      name: k.name,
      description: k.formula,
      numeratorDefinition: k.numeratorDefinition,
      denominatorDefinition: k.denominatorDefinition,
      sourceDescription: k.sourceDescription,
      refreshFrequency: k.refreshFrequency,
      active: true,
    };
    await prisma.kpiDefinition.upsert({
      where: { code: k.code },
      create: { id: seedId('kpi', k.code), code: k.code, ...data },
      update: data,
    });
  }
}
