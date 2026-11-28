// Preuves photographiques (§3.9, §4.14, D-009) :
// - stockage PRIVÉ sur disque, hors de tout dossier public ; seules les références sont en base ;
// - type réel vérifié par signature binaire (le type annoncé par le client n'est pas cru) ;
// - taille plafonnée, empreinte SHA-256, aucune URL publique : lecture via l'API, contrôle d'accès.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { findRepoRoot, type Prisma, type PrismaClient } from '@cecaw/database';
import { EVIDENCE_MAX_BYTES, grantedScope } from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';

type Tx = Prisma.TransactionClient;

/** Signature binaire -> type MIME accepté. */
export function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return { mime: 'image/jpeg', ext: 'jpg' };
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export class EvidenceStorage {
  readonly root: string;

  constructor(dir: string) {
    this.root = isAbsolute(dir) ? dir : resolve(findRepoRoot(), dir);
  }

  /** Chemin absolu d'une clé de stockage, sans possibilité de sortir de la racine. */
  pathOf(storageKey: string): string {
    const p = resolve(this.root, storageKey);
    if (!p.startsWith(this.root + sep))
      throw new AppError('INTERNAL_ERROR', 'Clé de stockage invalide.');
    return p;
  }

  async write(storageKey: string, data: Buffer) {
    const p = this.pathOf(storageKey);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data, { flag: 'wx' });
  }

  read(storageKey: string) {
    return readFile(this.pathOf(storageKey));
  }

  async remove(storageKey: string) {
    await unlink(this.pathOf(storageKey)).catch(() => undefined);
  }
}

export interface EvidenceUpload {
  reportId: string;
  fileName: string;
  data: Buffer;
  capturedAtDevice?: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
}

export class EvidenceService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly storage: EvidenceStorage,
    private readonly audit: AuditService,
  ) {}

  async create(
    tx: Tx,
    user: AuthUser,
    input: EvidenceUpload,
    meta: { requestId: string; ipAddress: string | null },
  ) {
    if (!grantedScope(user.permissions, 'evidence', 'create')) throw forbidden();
    const report = await tx.report.findUnique({
      where: { id: input.reportId },
      include: { mission: true },
    });
    if (!report || report.authorId !== user.id)
      throw notFound('Rapport introuvable ou hors de votre périmètre.');
    if (report.status !== 'DRAFT') {
      throw new AppError('BUSINESS_RULE', 'Les photos s’ajoutent avant la soumission du rapport.');
    }
    if (input.data.length === 0) throw new AppError('VALIDATION_ERROR', 'Fichier vide.');
    if (input.data.length > EVIDENCE_MAX_BYTES) {
      throw new AppError(
        'VALIDATION_ERROR',
        `Photo trop volumineuse (maximum ${EVIDENCE_MAX_BYTES / 1024 / 1024} Mo après compression).`,
      );
    }
    const kind = sniffImage(input.data);
    if (!kind)
      throw new AppError(
        'VALIDATION_ERROR',
        'Format refusé : seules les photos JPEG, PNG ou WebP sont acceptées.',
      );

    const sha = createHash('sha256').update(input.data).digest('hex');
    const now = new Date();
    const storageKey = join(
      String(now.getUTCFullYear()),
      String(now.getUTCMonth() + 1).padStart(2, '0'),
      `${randomUUID()}.${kind.ext}`,
    )
      .split(sep)
      .join('/');
    await this.storage.write(storageKey, input.data);
    try {
      const evidence = await tx.evidence.create({
        data: {
          reportId: report.id,
          visitId: report.visitId,
          evidenceType: 'PHOTO',
          storageKey,
          originalFileName: input.fileName.slice(0, 200),
          mimeType: kind.mime,
          sizeBytes: input.data.length,
          sha256: sha,
          capturedAtDevice: input.capturedAtDevice ? new Date(input.capturedAtDevice) : null,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          accuracyMeters: input.accuracyMeters ?? null,
          uploadedById: user.id,
        },
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'EVIDENCE_UPLOADED',
        entityType: 'Evidence',
        entityId: evidence.id,
        agencyId: report.mission.agencyId,
        after: {
          reportId: report.id,
          sha256: sha,
          sizeBytes: input.data.length,
          mimeType: kind.mime,
        },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return {
        id: evidence.id,
        reportId: report.id,
        mimeType: kind.mime,
        sizeBytes: input.data.length,
        sha256: sha,
        uploadedAtServer: evidence.uploadedAtServer.toISOString(),
      };
    } catch (error) {
      await this.storage.remove(storageKey); // pas de fichier orphelin si la transaction échoue
      throw error;
    }
  }

  /** Lecture : mêmes droits que le rapport auquel la preuve est rattachée. */
  async read(user: AuthUser, id: string) {
    const ev = await this.prisma.evidence.findUnique({
      where: { id },
      include: { report: { include: { mission: true } } },
    });
    const scope = grantedScope(user.permissions, 'evidence', 'read');
    const ok =
      !!ev?.report &&
      !!scope &&
      accessibleAgencyIds(user, scope).includes(ev.report.mission.agencyId) &&
      (scope === 'AGENCY' || ev.report.authorId === user.id);
    if (!ok) throw notFound('Pièce introuvable ou hors de votre périmètre.');
    return { evidence: ev!, data: await this.storage.read(ev!.storageKey) };
  }
}
