// T11 — Import idempotent d'une extraction fictive (F-024, D-029) : aperçu sans écriture,
// exécution unique par fichier, rejets ligne par ligne, mise à jour sans doublon ni suppression,
// périmètre d'agence, mode DEMO (fichier déclaré fictif), droits de consultation.
import { randomUUID } from 'node:crypto';
import { buildImportTemplate, doualaDayKey } from '@cecaw/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  get,
  login,
  post,
  setupTestApp,
  teardown,
  type Session,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
let ait: Session;
let ctl: Session;
let adf: Session;
let sup: Session;
let ag01: string;

/** Identifiants propres à cette exécution : la base de test n'est pas réinitialisée. */
const run = randomUUID().slice(0, 8).toUpperCase();
const id = (n: number) => `CB-T11-${run}-${n}`;
const loan = (n: number) => `CB-T11-${run}-L${n}`;
const daysAgo = (n: number) => doualaDayKey(new Date(Date.now() - n * 86_400_000));
const SNAPSHOT = daysAgo(40);

const clientsCsv = (name = 'TCHOUA Brice') =>
  [
    '# DONNEES FICTIVES',
    'identifiant_client;code_agence;nom;type_client;telephone;statut',
    `${id(1)};AG-01;${name};PARTICULIER;+237 000 000 001;ACTIF`,
    `${id(2)};AG-01;NJOYA Awa;ENTREPRENEUR_INDIVIDUEL;;ACTIF`,
    `${id(3)};AG-99;ABENA Luc;PARTICULIER;;ACTIF`,
    `${id(2)};AG-01;NJOYA Awa (doublon);PARTICULIER;;ACTIF`,
    `${id(4)};AG-01;;PARTICULIER;;ACTIF`,
  ].join('\n');

/** POST JSON avec la session (CSRF compris). */
const send = (s: Session | null, url: string, payload: unknown) =>
  post(ctx.app, s, url, { payload });

function body(entityType: string, content: string, extra: Record<string, unknown> = {}) {
  return {
    sourceSystem: 'CLOUDBANK',
    entityType,
    format: 'CSV',
    snapshotDate: SNAPSHOT,
    filename: `t11-${entityType.toLowerCase()}.csv`,
    content,
    ...extra,
  };
}

beforeAll(async () => {
  ctx = await setupTestApp();
  ag01 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  ait = await login(ctx.app, 'AIT-01');
  ctl = await login(ctx.app, 'CTL-01');
  adf = await login(ctx.app, 'ADF-01');
  sup = await login(ctx.app, 'SUP-01');
});
afterAll(async () => teardown(ctx));

describe('T11 — import contrôlé', () => {
  it('aperçu : aucune écriture, lignes valides et rejets motivés', async () => {
    const before = await ctx.prisma.clientReference.count();
    const res = await send(ait, '/api/v1/imports/preview', body('CLIENT', clientsCsv()));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      fictitious: true,
      totalRows: 5,
      validRows: 2,
      created: 2,
      updated: 0,
      rejectedRows: 3,
      alreadyImported: null,
      rejects: [
        { rowNumber: 5, errorCode: 'UNKNOWN_AGENCY' },
        { rowNumber: 6, errorCode: 'DUPLICATE_IN_FILE' },
        { rowNumber: 7, errorCode: 'REQUIRED_FIELD' },
      ],
    });
    expect(await ctx.prisma.clientReference.count()).toBe(before);
    expect(await ctx.prisma.importBatch.count({ where: { checksum: res.json().checksum } })).toBe(
      0,
    );
  });

  it('modèle de chargement clients (D-039) : accepté tel quel à l’aperçu, sans écriture', async () => {
    for (const format of ['CSV', 'JSON'] as const) {
      const tpl = buildImportTemplate('CLIENT', format, { example: true });
      const before = await ctx.prisma.clientReference.count();
      const res = await send(
        ait,
        '/api/v1/imports/preview',
        body('CLIENT', tpl.content, { format, filename: tpl.filename }),
      );
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({
        fictitious: true,
        totalRows: 1,
        validRows: 1,
        rejectedRows: 0,
      });
      expect(await ctx.prisma.clientReference.count()).toBe(before);
    }
  });
  it('exécution puis rejeu du même fichier : un seul lot, aucun doublon', async () => {
    const res = await send(ait, '/api/v1/imports/execute', body('CLIENT', clientsCsv()));
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ status: 'COMPLETED', importedCount: 2, rejectedCount: 3 });
    const clients = await ctx.prisma.clientReference.findMany({
      where: { sourceClientId: { in: [id(1), id(2)] } },
    });
    expect(clients).toHaveLength(2);
    expect(clients.every((c) => c.agencyId === ag01 && c.importBatchId === res.json().id)).toBe(
      true,
    );

    const again = await send(ait, '/api/v1/imports/execute', body('CLIENT', clientsCsv()));
    expect(again.statusCode).toBe(409);
    expect(again.json().details).toMatchObject({
      reason: 'ALREADY_IMPORTED',
      importId: res.json().id,
    });
    const preview = await send(ait, '/api/v1/imports/preview', body('CLIENT', clientsCsv()));
    expect(preview.json().alreadyImported).toMatchObject({ id: res.json().id });
    expect(
      await ctx.prisma.clientReference.count({
        where: { sourceClientId: { startsWith: `CB-T11-${run}` } },
      }),
    ).toBe(2);

    // Audit : comptes seulement, aucun nom importé.
    const ev = await ctx.prisma.auditEvent.findFirstOrThrow({
      where: { action: 'IMPORT_EXECUTED', entityId: res.json().id },
    });
    expect(ev.afterJson).toMatchObject({ imported: 2, rejected: 3 });
    expect(JSON.stringify(ev.afterJson)).not.toContain('TCHOUA');
  });

  it('fichier corrigé : mise à jour sur la clé source, jamais de doublon ni de suppression', async () => {
    const corrected = [
      '# DONNEES FICTIVES',
      'identifiant_client;code_agence;nom;type_client;telephone;statut',
      `${id(1)};AG-01;TCHOUA Brice Junior;PARTICULIER;;INACTIF`,
    ].join('\n');
    const res = await send(ait, '/api/v1/imports/execute', body('CLIENT', corrected));
    expect(res.statusCode, res.body).toBe(201);
    const c1 = await ctx.prisma.clientReference.findUniqueOrThrow({
      where: { sourceSystem_sourceClientId: { sourceSystem: 'CLOUDBANK', sourceClientId: id(1) } },
    });
    expect(c1).toMatchObject({ displayName: 'TCHOUA Brice Junior', status: 'INACTIF' });
    // Le client 2, absent du nouveau fichier, est conservé tel quel.
    expect(
      await ctx.prisma.clientReference.count({
        where: { sourceClientId: { startsWith: `CB-T11-${run}` } },
      }),
    ).toBe(2);

    // Données plus anciennes que celles en base : rejetées, pas d'écrasement.
    const stale = await send(
      ait,
      '/api/v1/imports/preview',
      body('CLIENT', corrected.replace('Junior', 'Ancien'), { snapshotDate: daysAgo(60) }),
    );
    expect(stale.json().rejects).toEqual([
      expect.objectContaining({ rowNumber: 3, errorCode: 'STALE_DATA' }),
    ]);
  });

  it('crédits puis snapshot : montants décimaux, snapshot jamais remplacé', async () => {
    const loans = [
      '# DONNEES FICTIVES',
      'identifiant_credit;identifiant_client;encours;statut_credit;jours_retard',
      `${loan(1)};${id(1)};1 250 000,50;IMPAYE;45`,
      `${loan(2)};${id(2)};800000;SAIN;0`,
      `${loan(3)};CB-INCONNU;100;SAIN;0`,
    ].join('\n');
    const l = await send(ait, '/api/v1/imports/execute', body('LOAN', loans));
    expect(l.statusCode, l.body).toBe(201);
    expect(l.json()).toMatchObject({ importedCount: 2, rejectedCount: 1 });
    const l1 = await ctx.prisma.loanReference.findFirstOrThrow({
      where: { sourceLoanId: loan(1) },
    });
    expect(l1.outstandingBalance.toString()).toBe('1250000.5');
    expect(l1.agencyId).toBe(ag01);

    const snap = [
      '# DONNEES FICTIVES',
      'identifiant_credit;montant_impaye;jours_retard;classification',
      `${loan(1)};150000;45;Retard 31-90 j (fictif)`,
    ].join('\n');
    const s = await send(ait, '/api/v1/imports/execute', body('DEBTOR_SNAPSHOT', snap));
    expect(s.statusCode, s.body).toBe(201);
    const rows = await ctx.prisma.debtorSnapshot.findMany({ where: { loanId: l1.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.overdueAmount.toString()).toBe('150000');

    // Autre fichier (contenu différent) pour la même date : la ligne existante est rejetée.
    const again = await send(ait, '/api/v1/imports/preview', body('DEBTOR_SNAPSHOT', `${snap}\n`));
    expect(again.json()).toMatchObject({
      validRows: 0,
      rejects: [{ rowNumber: 3, errorCode: 'SNAPSHOT_ROW_EXISTS' }],
    });
  });

  it('le snapshot le plus récent (jeu pédagogique) reste inchangé', async () => {
    const latest = await ctx.prisma.debtorSnapshot.aggregate({ _max: { snapshotDate: true } });
    expect(latest._max.snapshotDate!.toISOString().slice(0, 10) > SNAPSHOT).toBe(true);
  });

  it('refus de fichier : non fictif en DEMO, date future, en-tête non conforme', async () => {
    const plain = clientsCsv().split('\n').slice(1).join('\n');
    const notFictitious = await send(ait, '/api/v1/imports/preview', body('CLIENT', plain));
    expect(notFictitious.statusCode).toBe(422);
    expect(notFictitious.json().details).toEqual({ reason: 'NOT_FICTITIOUS' });

    const future = await send(
      ait,
      '/api/v1/imports/preview',
      body('CLIENT', clientsCsv(), { snapshotDate: daysAgo(-2) }),
    );
    expect(future.statusCode).toBe(422);
    expect(future.json().details).toEqual({ reason: 'FUTURE_SNAPSHOT' });

    const header = await send(
      ait,
      '/api/v1/imports/preview',
      body('LOAN', '# DONNEES FICTIVES\nidentifiant;montant\nX;1'),
    );
    expect(header.statusCode).toBe(422);
    expect(header.json().message).toMatch(/colonnes manquantes/);

    const invalid = await send(ait, '/api/v1/imports/preview', {
      ...body('CLIENT', clientsCsv()),
      sourceSystem: 'AUTRE',
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('une ligne d’une agence hors périmètre est rejetée et n’est montrée qu’à son périmètre', async () => {
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'AIT-01' } });
    const ag02 = await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } });
    const scope = await ctx.prisma.userAgencyScope.findFirstOrThrow({
      where: { userId: user.id, agencyId: ag02.id, validTo: null },
    });
    await ctx.prisma.userAgencyScope.update({
      where: { id: scope.id },
      data: { validTo: new Date() },
    });
    try {
      const restricted = await login(ctx.app, 'AIT-01');
      const csv = [
        '# DONNEES FICTIVES',
        'identifiant_client;code_agence;nom;type_client;telephone;statut',
        `${id(10)};AG-02;EKANI Paul;PARTICULIER;;ACTIF`,
        `${id(11)};AG-01;MVONDO Iris;PARTICULIER;;ACTIF`,
      ].join('\n');
      const res = await send(restricted, '/api/v1/imports/execute', body('CLIENT', csv));
      expect(res.statusCode, res.body).toBe(201);
      expect(res.json()).toMatchObject({ importedCount: 1, rejectedCount: 1 });
      expect(await ctx.prisma.clientReference.count({ where: { sourceClientId: id(10) } })).toBe(0);
      const rejects = await get(ctx.app, restricted, `/api/v1/imports/${res.json().id}/rejects`);
      expect(rejects.json().total).toBe(0);

      // Un superviseur n'a aucun droit sur les imports ; le contrôle (AG-02 inclus) voit le rejet.
      const seen = await get(ctx.app, ctl, `/api/v1/imports/${res.json().id}/rejects`);
      expect(seen.json().items).toEqual([
        expect.objectContaining({ rowNumber: 3, errorCode: 'AGENCY_OUT_OF_SCOPE' }),
      ]);
    } finally {
      await ctx.prisma.userAgencyScope.update({ where: { id: scope.id }, data: { validTo: null } });
    }
  });

  it('droits : consultation pour le contrôle et l’administration fonctionnelle, exécution IT seule', async () => {
    const list = await get(ctx.app, adf, '/api/v1/imports');
    expect(list.statusCode).toBe(200);
    expect(list.json().total).toBeGreaterThan(0);
    // Rejets à agence inconnue : réservés à qui peut corriger le fichier (exécution).
    const batch = await ctx.prisma.importBatch.findFirstOrThrow({
      where: { rejects: { some: { errorCode: 'UNKNOWN_AGENCY' } }, filename: 't11-client.csv' },
      orderBy: { startedAt: 'desc' },
    });
    const forAit = await get(ctx.app, ait, `/api/v1/imports/${batch.id}/rejects`);
    expect(forAit.json().items.map((r: { errorCode: string }) => r.errorCode)).toContain(
      'UNKNOWN_AGENCY',
    );
    const forCtl = await get(ctx.app, ctl, `/api/v1/imports/${batch.id}/rejects`);
    expect(forCtl.json().items.map((r: { errorCode: string }) => r.errorCode)).not.toContain(
      'UNKNOWN_AGENCY',
    );

    expect(
      (await send(ctl, '/api/v1/imports/preview', body('CLIENT', clientsCsv()))).statusCode,
    ).toBe(403);
    expect(
      (await send(adf, '/api/v1/imports/execute', body('CLIENT', clientsCsv()))).statusCode,
    ).toBe(403);
    expect((await get(ctx.app, sup, '/api/v1/imports')).statusCode).toBe(403);
    expect((await get(ctx.app, null, '/api/v1/imports')).statusCode).toBe(401);
    expect((await get(ctx.app, ait, `/api/v1/imports/${randomUUID()}`)).statusCode).toBe(404);
  });

  it('un rejet d’import ne se modifie ni ne se supprime (trigger)', async () => {
    const r = await ctx.prisma.importReject.findFirstOrThrow();
    await expect(
      ctx.prisma.importReject.update({ where: { id: r.id }, data: { errorMessage: 'x' } }),
    ).rejects.toThrow(/CECAW360_IMPORT_REJECT_KEPT/);
    await expect(ctx.prisma.importReject.delete({ where: { id: r.id } })).rejects.toThrow(
      /CECAW360_IMPORT_REJECT_KEPT/,
    );
  });
});
it('importe un portefeuille AUXOBANK et permet une tournée partiellement visitée', async () => {
  const rows = [1, 2, 3].map((n) => ({
    identifiant_client: id(100 + n),
    code_agence: 'AG-01',
    nom: 'Client tournée ' + n,
    type_client: 'PARTICULIER',
    statut: 'ACTIF',
    code_collecteur: n === 3 ? 'autre-' + run : run,
    nom_collecteur: 'Collecteur test',
  }));
  const res = await send(
    ait,
    '/api/v1/imports/execute',
    body('CLIENT', JSON.stringify({ donnees_fictives: true, lignes: rows }), {
      sourceSystem: 'AUXOBANK',
      format: 'JSON',
      filename: 'tournee.json',
    }),
  );
  expect(res.statusCode, res.body).toBe(201);
  const list = await get(
    ctx.app,
    sup,
    '/api/v1/missions/collector-portfolio?agencyId=' + ag01 + '&collectorCode=' + run,
  );
  expect(list.statusCode, list.body).toBe(200);
  const clients = list.json() as { id: string }[];
  expect(clients).toHaveLength(2);
  const type = await ctx.prisma.missionType.findUniqueOrThrow({
    where: { code: 'MOBILE_SAVINGS_SUPERVISION' },
  });
  const agent = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'AGT-001' } });
  const mission = {
    missionTypeId: type.id,
    agencyId: ag01,
    title: 'Sortie du collecteur',
    targetType: 'CLIENT',
    targetId: clients[0]!.id,
    collectorCode: run,
    clientIds: clients.map((c) => c.id),
    assignedToId: agent.id,
    scheduledStartAt: new Date().toISOString(),
    scheduledEndAt: new Date(Date.now() + 3600000).toISOString(),
  };
  const create = (payload: unknown) =>
    post(ctx.app, sup, '/api/v1/missions', {
      payload,
      headers: { 'idempotency-key': randomUUID() },
    });
  expect((await create({ ...mission, collectorCode: 'autre-' + run })).statusCode).toBe(422);
  const created = await create(mission);
  expect(created.statusCode, created.body).toBe(201);
  const mid = created.json().id;
  await ctx.prisma.mission.update({ where: { id: mid }, data: { status: 'IN_PROGRESS' } });
  const visit = await post(
    ctx.app,
    await login(ctx.app, 'AGT-001'),
    '/api/v1/missions/' + mid + '/supervision-stops/' + clients[0]!.id,
    {
      payload: {
        outcome: 'ABSENT',
        recordedAtDevice: new Date().toISOString(),
        offline: false,
      },
      headers: { 'idempotency-key': randomUUID() },
    },
  );
  expect(visit.statusCode, visit.body).toBe(200);
  const detail = await get(ctx.app, sup, '/api/v1/missions/' + mid);
  expect(detail.json().supervisionStops.map((s: { outcome: string | null }) => s.outcome)).toEqual([
    'ABSENT',
    null,
  ]);
});
