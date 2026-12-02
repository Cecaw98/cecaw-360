// Garanties et cautions déclarées sur le terrain et importées (D-041) : saisie idempotente dans
// l'agence du crédit, origine CECAW360 visible et jamais fusionnée, trois horodatages, audit sans
// donnée personnelle, refus hors périmètre, import rattaché à un crédit déjà importé.
import { randomUUID } from 'node:crypto';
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
let agent: Session;
let ctl: Session;
let ait: Session;
let clientId: string;
let loanId: string;
let foreignLoanId: string;
const stamp = randomUUID().slice(0, 8);
const send = (s: Session | null, url: string, payload: unknown, key = randomUUID()) =>
  post(ctx.app, s, url, { payload, headers: { 'idempotency-key': key } });
const now = () => new Date().toISOString();

beforeAll(async () => {
  ctx = await setupTestApp();
  agent = await login(ctx.app, 'AGT-001');
  ctl = await login(ctx.app, 'CTL-01');
  ait = await login(ctx.app, 'AIT-01');
  const ag01 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  const ag02 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } })).id;
  const client = async (agencyId: string, suffix: string) =>
    ctx.prisma.clientReference.create({
      data: {
        sourceSystem: 'CLOUDBANK',
        sourceClientId: `GAR-${stamp}-${suffix}`,
        displayName: `Client fictif ${suffix}`,
        clientType: 'PARTICULIER',
        status: 'ACTIF',
        agencyId,
      },
    });
  const loan = async (c: { id: string; agencyId: string }, suffix: string) =>
    ctx.prisma.loanReference.create({
      data: {
        sourceSystem: 'CLOUDBANK',
        sourceLoanId: `GAR-LOAN-${stamp}-${suffix}`,
        clientId: c.id,
        agencyId: c.agencyId,
        outstandingBalance: '500000.00',
        loanStatus: 'IMPAYE',
        daysPastDue: 12,
        snapshotAt: new Date(Date.now() - 86_400_000),
      },
    });
  const own = await client(ag01, 'own');
  clientId = own.id;
  loanId = (await loan(own, 'own')).id;
  foreignLoanId = (await loan(await client(ag02, 'foreign'), 'foreign')).id;
});
afterAll(async () => teardown(ctx));

describe('Saisie terrain d’une garantie ou d’une caution (D-041)', () => {
  it('garantie avec lieu GPS : origine CECAW360, trois horodatages, lieu « visité », audit', async () => {
    const key = randomUUID();
    const body = {
      recordedAtDevice: now(),
      offlineQueued: true,
      guaranteeType: 'NANTISSEMENT',
      description: 'Moto fictive de livraison',
      ownedByBorrower: true,
      locations: [
        {
          locationType: 'GUARANTEE',
          addressText: 'Garage fictif, Akwa',
          gps: {
            latitude: 4.05,
            longitude: 9.7,
            accuracyMeters: 12,
            capturedAtDevice: now(),
          },
        },
      ],
    };
    const res = await send(agent, `/api/v1/loans/${loanId}/guarantees`, body, key);
    expect(res.statusCode, res.body).toBe(201);
    const created = res.json();
    expect(created).toMatchObject({
      type: 'NANTISSEMENT',
      origin: 'FIELD_DECLARED',
      locations: [{ locationType: 'GUARANTEE', verificationStatus: 'VISITED' }],
    });
    expect(created.reference).toMatch(/^CECAW-GA-\d{4}-\d{6}$/);
    const row = await ctx.prisma.guaranteeReference.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(row).toMatchObject({ sourceSystem: 'CECAW360', loanId, ownerClientId: clientId });
    expect(row.recordedAtDevice).not.toBeNull();
    expect(row.receivedAtServer).not.toBeNull();
    expect(row.syncedAtServer).not.toBeNull();
    expect(row.importBatchId).toBeNull();

    // Rejeu de la même clé : même réponse, aucun doublon.
    const again = await send(agent, `/api/v1/loans/${loanId}/guarantees`, body, key);
    expect(again.json().id).toBe(created.id);
    expect(await ctx.prisma.guaranteeReference.count({ where: { loanId } })).toBe(1);

    const audit = await ctx.prisma.auditEvent.findFirstOrThrow({
      where: { action: 'GUARANTEE_DECLARED', entityId: created.id },
    });
    expect(audit.afterJson).toMatchObject({ loanId, offlineQueued: true });
  });

  it('caution : visible sur le dossier avec son origine, sans nom ni téléphone dans l’audit', async () => {
    const res = await send(agent, `/api/v1/loans/${loanId}/guarantors`, {
      recordedAtDevice: now(),
      name: 'NGONO Paul (fictif)',
      phone: '+237 000 200 001',
      locations: [{ locationType: 'GUARANTOR_HOME', addressText: 'Domicile fictif, Bonapriso' }],
    });
    expect(res.statusCode, res.body).toBe(201);
    const id = res.json().id;
    expect(res.json().reference).toMatch(/^CECAW-CA-\d{4}-\d{6}$/);
    const row = await ctx.prisma.guarantorReference.findUniqueOrThrow({ where: { id } });
    expect(row.syncedAtServer).toBeNull(); // saisie en ligne : pas de synchronisation différée
    const audit = await ctx.prisma.auditEvent.findFirstOrThrow({
      where: { action: 'GUARANTOR_DECLARED', entityId: id },
    });
    expect(JSON.stringify(audit.afterJson)).not.toContain('NGONO');
    expect(JSON.stringify(audit.afterJson)).not.toContain('200 001');

    const loans = await get(ctx.app, agent, `/api/v1/clients/${clientId}/loans?loanId=${loanId}`);
    expect(loans.statusCode, loans.body).toBe(200);
    const loan = loans.json().items[0];
    expect(loan.guarantors[0]).toMatchObject({
      name: 'NGONO Paul (fictif)',
      origin: 'FIELD_DECLARED',
      declaredBy: expect.any(String),
    });
    expect(loan.guarantees[0].origin).toBe('FIELD_DECLARED');
  });

  it('refus : autre agence (404), profil sans droit (403), sans session (401), saisie invalide (400)', async () => {
    const body = { recordedAtDevice: now(), guaranteeType: 'GAGE' };
    expect((await send(agent, `/api/v1/loans/${foreignLoanId}/guarantees`, body)).statusCode).toBe(
      404,
    );
    expect((await send(agent, `/api/v1/loans/${randomUUID()}/guarantees`, body)).statusCode).toBe(
      404,
    );
    expect((await send(ctl, `/api/v1/loans/${loanId}/guarantees`, body)).statusCode).toBe(403);
    expect((await send(null, `/api/v1/loans/${loanId}/guarantees`, body)).statusCode).toBe(401);
    expect(
      (await send(agent, `/api/v1/loans/${loanId}/guarantees`, { recordedAtDevice: now() }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await send(agent, `/api/v1/loans/${loanId}/guarantors`, {
          recordedAtDevice: now(),
          name: 'Caution fictive',
          locations: [{ locationType: 'GUARANTEE', addressText: 'Lieu incompatible' }],
        })
      ).statusCode,
    ).toBe(400);
    expect(await ctx.prisma.guaranteeReference.count({ where: { loanId: foreignLoanId } })).toBe(0);
  });
});

describe('Import des garanties et cautions (D-041)', () => {
  const snapshotDate = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
  const body = (entityType: string, lines: string[]) => ({
    sourceSystem: 'CLOUDBANK',
    entityType,
    format: 'CSV',
    snapshotDate,
    filename: `gar-${stamp}-${entityType.toLowerCase()}.csv`,
    content: ['# DONNEES FICTIVES', ...lines].join('\n'),
  });

  it('garanties : création sur un crédit importé, rejets motivés, jamais de fusion avec la saisie terrain', async () => {
    const res = await post(ctx.app, ait, '/api/v1/imports/execute', {
      payload: body('GUARANTEE', [
        'identifiant_garantie;identifiant_credit;type_garantie;description;adresse;identifiant_client_proprietaire',
        `GA-${stamp}-1;GAR-LOAN-${stamp}-own;HYPOTHEQUE;Terrain fictif;Bastos;GAR-${stamp}-own`,
        `GA-${stamp}-2;CREDIT-INCONNU;GAGE;;;`,
        `GA-${stamp}-3;GAR-LOAN-${stamp}-own;GAGE;;;CLIENT-INCONNU`,
      ]),
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ importedCount: 1, rejectedCount: 2 });
    const all = await ctx.prisma.guaranteeReference.findMany({ where: { loanId } });
    expect(all.map((g) => g.sourceSystem).sort()).toEqual(['CECAW360', 'CLOUDBANK']);
    expect(all.find((g) => g.sourceSystem === 'CLOUDBANK')).toMatchObject({
      sourceGuaranteeId: `GA-${stamp}-1`,
      ownerClientId: clientId,
    });
    const rejects = await ctx.prisma.importReject.findMany({
      where: { importBatchId: res.json().id },
      orderBy: { rowNumber: 'asc' },
    });
    expect(rejects.map((r) => r.errorCode)).toEqual(['UNKNOWN_LOAN', 'UNKNOWN_OWNER']);
  });

  it('cautions : création puis mise à jour sur la clé source, sans doublon', async () => {
    const header = 'identifiant_caution;identifiant_credit;nom;telephone;description';
    const first = await post(ctx.app, ait, '/api/v1/imports/execute', {
      payload: body('GUARANTOR', [header, `CA-${stamp}-1;GAR-LOAN-${stamp}-own;MBALLA Jean;;`]),
    });
    expect(first.statusCode, first.body).toBe(201);
    const second = await post(ctx.app, ait, '/api/v1/imports/execute', {
      payload: {
        ...body('GUARANTOR', [
          header,
          `CA-${stamp}-1;GAR-LOAN-${stamp}-own;MBALLA Jean;+237 000 300 001;Oncle (fictif)`,
        ]),
        filename: `gar-${stamp}-cautions-v2.csv`,
      },
    });
    expect(second.statusCode, second.body).toBe(201);
    const rows = await ctx.prisma.guarantorReference.findMany({
      where: { sourceSystem: 'CLOUDBANK', sourceGuarantorId: `CA-${stamp}-1` },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ phone: '+237 000 300 001', declaredById: null });
  });
});
