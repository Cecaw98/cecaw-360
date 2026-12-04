// Seed — clientèle fictive : extractions de démonstration CLOUDBANK / AUXOBANK, prospects, lieux.
// Les identifiants source (CB-DEMO-…, AX-DEMO-…) sont volontairement fictifs : ils ne reproduisent
// aucun format réel de CLOUDBANK ou AUXOBANK (règle 11). Les téléphones utilisent le préfixe
// +237 000, qui ne peut pas correspondre à un abonné réel.
import { createHash } from 'node:crypto';
import type { PrismaClient } from '../../src/generated/prisma/client.ts';
import {
  ACTIVITIES,
  AGENCIES,
  BUSINESS_PREFIXES,
  FIRST_NAMES,
  LAST_NAMES,
  PROSPECT_INTERESTS,
  type AgencySeed,
} from './reference-data.ts';
import { type Rng, addDays, pad, seedId } from './random.ts';
import type { SeedUser } from './users.ts';

export interface ClientVolumes {
  clients: number;
  prospects: number;
}

const CLIENT_TYPES = ['PARTICULIER', 'ENTREPRENEUR_INDIVIDUEL', 'GROUPEMENT'];

function agentsByAgency(plan: SeedUser[]) {
  const map = new Map<string, string[]>();
  for (const u of plan) {
    if (u.role !== 'AGENT_TERRAIN' || !u.agencyCode) continue;
    map.set(u.agencyCode, [...(map.get(u.agencyCode) ?? []), seedId('user', u.employeeCode)]);
  }
  return map;
}

/** Répartit n éléments entre agences au prorata de leurs agents terrain. */
function agencyFor(index: number, total: number): AgencySeed {
  const weights = AGENCIES.map((a) => a.fieldAgents);
  const sum = weights.reduce((s, w) => s + w, 0);
  let cumulative = 0;
  const position = (index + 0.5) / total;
  for (const a of AGENCIES) {
    cumulative += a.fieldAgents / sum;
    if (position < cumulative) return a;
  }
  return AGENCIES[AGENCIES.length - 1]!;
}

function locationData(
  rng: Rng,
  agency: AgencySeed,
  owner: { type: 'CLIENT' | 'PROSPECT'; id: string },
  locationType: 'HOME' | 'BUSINESS',
  status: 'DECLARED' | 'VISITED' | 'VERIFIED',
  key: string,
  verifiedById: string | null,
  verifiedAt: Date | null,
) {
  const neighborhood = rng.pick(agency.neighborhoods);
  const withCoordinates = status !== 'DECLARED' || rng.chance(0.6);
  return {
    id: seedId('location', key),
    ownerType: owner.type,
    ownerId: owner.id,
    agencyId: seedId('agency', agency.code),
    locationType,
    description: locationType === 'HOME' ? 'Domicile déclaré' : 'Lieu d’activité',
    addressText: `${neighborhood}, ${agency.city} — repère fictif n° ${rng.int(1, 300)}`,
    neighborhood,
    city: agency.city,
    latitude: withCoordinates ? rng.jitter(agency.latitude, 3_000) : null,
    longitude: withCoordinates ? rng.jitter(agency.longitude, 3_000) : null,
    accuracyMeters: withCoordinates ? rng.int(4, 35) : null,
    verificationStatus: status,
    verifiedAt: status === 'VERIFIED' ? verifiedAt : null,
    verifiedById: status === 'VERIFIED' ? verifiedById : null,
  } as const;
}

export async function seedClients(
  prisma: PrismaClient,
  rng: Rng,
  plan: SeedUser[],
  volumes: ClientVolumes,
  anchor: Date,
  historyStart: Date,
) {
  const agents = agentsByAgency(plan);
  const snapshotDate = addDays(anchor, -1);

  // Lots d'import de démonstration (un par système source).
  const batches = {
    CLOUDBANK: seedId('import', 'CLOUDBANK:clients'),
    AUXOBANK: seedId('import', 'AUXOBANK:clients'),
  } as const;
  for (const source of ['CLOUDBANK', 'AUXOBANK'] as const) {
    const filename = `DEMO_${source}_clients_fictifs.csv`;
    await prisma.importBatch.upsert({
      where: { id: batches[source] },
      create: {
        id: batches[source],
        sourceSystem: source,
        entityType: 'CLIENT',
        filename,
        checksum: createHash('sha256').update(`demo:${filename}`).digest('hex'),
        snapshotDate,
        startedAt: snapshotDate,
        finishedAt: snapshotDate,
        status: 'COMPLETED',
      },
      update: {},
    });
  }

  const clients = [];
  const locations = [];
  for (let i = 1; i <= volumes.clients; i++) {
    const agency = agencyFor(i - 1, volumes.clients);
    const source = rng.chance(0.7) ? 'CLOUDBANK' : 'AUXOBANK';
    const prefix = source === 'CLOUDBANK' ? 'CB' : 'AX';
    const first = rng.pick(FIRST_NAMES);
    const last = rng.pick(LAST_NAMES);
    const clientType = rng.pick(CLIENT_TYPES);
    const displayName =
      clientType === 'GROUPEMENT'
        ? `GIC ${rng.pick(ACTIVITIES)} ${last}`
        : `${last.toUpperCase()} ${first}`;
    const id = seedId('client', i);
    const agentId = rng.pick(agents.get(agency.code)!);
    clients.push({
      id,
      sourceSystem: source,
      sourceClientId: `${prefix}-DEMO-${pad(i, 6)}`,
      agencyId: seedId('agency', agency.code),
      displayName,
      clientType,
      phone: `+237 000 ${pad(rng.int(0, 999), 3)} ${pad(rng.int(0, 999), 3)}`,
      status: rng.chance(0.93) ? 'ACTIF' : 'INACTIF',
      assignedAgentId: agentId,
      sourceSnapshotAt: snapshotDate,
      importBatchId: batches[source],
    } as const);

    // ~55 % des clients ont un domicile connu, ~20 % un lieu d'activité (D-012 : ~500 lieux au total).
    const verifiedAt = addDays(historyStart, rng.int(0, 170));
    const statusRoll = rng.next();
    const status = statusRoll < 0.75 ? 'VERIFIED' : statusRoll < 0.92 ? 'VISITED' : 'DECLARED';
    if (rng.chance(0.55)) {
      locations.push(
        locationData(
          rng,
          agency,
          { type: 'CLIENT', id },
          'HOME',
          status,
          `client:${i}:home`,
          agentId,
          verifiedAt,
        ),
      );
    }
    if (rng.chance(0.2)) {
      locations.push(
        locationData(
          rng,
          agency,
          { type: 'CLIENT', id },
          'BUSINESS',
          status,
          `client:${i}:business`,
          agentId,
          verifiedAt,
        ),
      );
    }
  }
  for (const agency of AGENCIES) {
    const collectorCode = `AX-DEMO-COL-${agency.code}`;
    const agentId = agents.get(agency.code)![0]!;
    for (let i = 1; i <= 4; i++) {
      clients.push({
        id: seedId('client', `mobile-savings:${agency.code}:${i}`),
        sourceSystem: 'AUXOBANK',
        sourceClientId: `AX-DEMO-PORT-${agency.code}-${pad(i, 3)}`,
        agencyId: seedId('agency', agency.code),
        displayName: `Client fictif Épargne ${agency.code} ${pad(i, 3)}`,
        clientType: 'PARTICULIER',
        phone: null,
        status: 'ACTIF',
        assignedAgentId: agentId,
        sourceSnapshotAt: snapshotDate,
        importBatchId: batches.AUXOBANK,
        collectorCode,
        collectorName: `Collecteur fictif ${agency.code}`,
      } as const);
    }
  }
  await prisma.clientReference.createMany({ data: clients, skipDuplicates: true });

  const statuses = ['NEW', 'CONTACTED', 'HOT', 'WARM', 'COLD', 'CONVERTED', 'CLOSED'] as const;
  const weights = [0.2, 0.2, 0.12, 0.18, 0.15, 0.08, 0.07];
  const prospects = [];
  for (let i = 1; i <= volumes.prospects; i++) {
    const agency = agencyFor(i - 1, volumes.prospects);
    const agentId = rng.pick(agents.get(agency.code)!);
    let roll = rng.next();
    let status: (typeof statuses)[number] = 'NEW';
    for (const [k, w] of weights.entries()) {
      if (roll < w) {
        status = statuses[k]!;
        break;
      }
      roll -= w;
    }
    const createdAt = addDays(historyStart, rng.int(0, 175));
    const id = seedId('prospect', i);
    const last = rng.pick(LAST_NAMES);
    const activity = rng.pick(ACTIVITIES);
    // Un prospect converti conserve son identifiant et pointe vers un client de la même agence.
    const convertedClient =
      status === 'CONVERTED'
        ? clients.find((c) => c.agencyId === seedId('agency', agency.code) && rng.chance(0.2))
        : undefined;
    prospects.push({
      id,
      reference: `PRO-${createdAt.getUTCFullYear()}-${pad(i, 4)}`,
      firstName: rng.pick(FIRST_NAMES),
      lastName: last,
      businessName: rng.chance(0.6) ? `${rng.pick(BUSINESS_PREFIXES)} ${last}` : null,
      phone: `+237 000 ${pad(rng.int(0, 999), 3)} ${pad(rng.int(0, 999), 3)}`,
      activity,
      interest: rng.pick(PROSPECT_INTERESTS),
      qualification: status === 'HOT' ? 'Besoin confirmé, dossier à constituer' : null,
      agencyId: seedId('agency', agency.code),
      assignedAgentId: agentId,
      status: convertedClient || status !== 'CONVERTED' ? status : 'HOT',
      convertedClientId: convertedClient?.id ?? null,
      convertedAt: convertedClient ? addDays(createdAt, rng.int(10, 40)) : null,
      createdById: agentId,
      createdAt,
    } as const);
    if (rng.chance(0.45)) {
      locations.push(
        locationData(
          rng,
          agency,
          { type: 'PROSPECT', id },
          'BUSINESS',
          rng.chance(0.7) ? 'DECLARED' : 'VISITED',
          `prospect:${i}:business`,
          null,
          null,
        ),
      );
    }
  }
  await prisma.prospect.createMany({ data: prospects, skipDuplicates: true });
  await prisma.location.createMany({ data: locations, skipDuplicates: true });

  for (const source of ['CLOUDBANK', 'AUXOBANK'] as const) {
    const count = clients.filter((c) => c.sourceSystem === source).length;
    await prisma.importBatch.update({
      where: { id: batches[source] },
      data: { importedCount: count },
    });
  }
  return { clients: clients.length, prospects: prospects.length, locations: locations.length };
}
