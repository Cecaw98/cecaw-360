import type { ProjectTaskQuery } from '@cecaw/shared';
import type { Prisma } from '@cecaw/database';
import type { PrismaClient } from '@cecaw/database';
import {
  projectTaskSchema,
  THRESHOLDS,
  THRESHOLD_CODES,
  type ThresholdCode,
  type ThresholdUpdate,
  type ProjectTaskCreate,
  type ProjectTaskUpdate,
} from '@cecaw/shared';
import { AppError, notFound } from '../../lib/errors.js';
import { canonicalJson, sha256 } from '../../lib/hash.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AdminMeta } from '../user-admin/user-admin.service.js';

export class AdministrationService {
  constructor(
    private readonly db: PrismaClient,
    private readonly audit: AuditService,
  ) {}
  async thresholds() {
    const rows = await this.db.thresholdSetting.findMany();
    return {
      items: THRESHOLD_CODES.map((code) => {
        const row = rows.find((r) => r.code === code);
        return {
          ...THRESHOLDS[code],
          revision: row?.revision ?? 0,
          value: row?.value ?? THRESHOLDS[code].defaultValue,
          provisional: row?.provisional ?? true,
        };
      }),
    };
  }
  async updateThreshold(
    user: AuthUser,
    code: ThresholdCode,
    body: ThresholdUpdate,
    meta: AdminMeta,
  ) {
    const bounds = THRESHOLDS[code];
    if (body.value < bounds.min || body.value > bounds.max)
      throw new AppError(
        'VALIDATION_ERROR',
        `La valeur doit être comprise entre ${bounds.min} et ${bounds.max}.`,
      );
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`threshold:${code}`}))`;
      const before = await tx.thresholdSetting.findUnique({ where: { code } });
      const value = before?.value ?? THRESHOLDS[code].defaultValue;
      if (value !== body.expectedValue || (before?.revision ?? 0) !== body.expectedRevision)
        throw new AppError('CONFLICT', 'Ce réglage a été modifié. Rechargez la page.');
      const result = await tx.thresholdSetting.upsert({
        where: { code },
        create: { code, value: body.value, provisional: true, updatedById: user.id },
        update: { value: body.value, revision: { increment: 1 }, updatedById: user.id },
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'THRESHOLD_UPDATED',
        entityType: 'ThresholdSetting',
        entityId: result.id,
        before: { code, value, revision: before?.revision ?? 0 },
        after: { code, value: result.value, revision: result.revision },
        reason: body.reason,
        ...meta,
      });
      return { code, value: result.value, revision: result.revision };
    });
  }
  private taskWhere(query: Partial<ProjectTaskQuery>): Prisma.ProjectTaskWhereInput {
    return {
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.module ? { module: query.module } : {}),
      ...(query.platform ? { platforms: { has: query.platform } } : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' } },
              { description: { contains: query.q, mode: 'insensitive' } },
              { module: { contains: query.q, mode: 'insensitive' } },
              { ownerLabel: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
  }
  async taskStats(query: Partial<ProjectTaskQuery>) {
    const rows = await this.db.projectTask.findMany({
      where: this.taskWhere(query),
      select: { status: true, module: true, priority: true },
    });
    const done = rows.filter((r) => r.status === 'DONE').length;
    return {
      total: rows.length,
      done,
      working: rows.filter((r) => r.status === 'IN_PROGRESS' || r.status === 'REVIEW').length,
      blocked: rows.filter((r) => r.status === 'BLOCKED').length,
      urgentOutstanding: rows.filter((r) => r.priority === 'URGENT' && r.status !== 'DONE').length,
      progress: rows.length ? Math.round((done * 100) / rows.length) : null,
      modules: [...new Set(rows.map((r) => r.module))].sort().map((name) => ({
        name,
        total: rows.filter((r) => r.module === name).length,
        done: rows.filter((r) => r.module === name && r.status === 'DONE').length,
      })),
    };
  }
  async listTasks(query: ProjectTaskQuery) {
    const where = this.taskWhere(query);
    const [items, total] = await this.db.$transaction([
      this.db.projectTask.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.db.projectTask.count({ where }),
    ]);
    return { items: items.map(taskView), total, page: query.page, pageSize: query.pageSize };
  }
  async createTask(user: AuthUser, body: ProjectTaskCreate, meta: AdminMeta) {
    const { idempotencyKey, ...data } = body;
    const creationHash = sha256(canonicalJson({ ...data, actorId: user.id }));
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${idempotencyKey}))`;
      const existing = await tx.projectTask.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.creationHash !== creationHash)
          throw new AppError('CONFLICT', 'Cette clé a déjà été utilisée pour une autre tâche.');
        return taskView(existing);
      }
      const task = await tx.projectTask.create({
        data: {
          ...data,
          dueDate: dateOf(data.dueDate),
          idempotencyKey,
          creationHash,
          createdById: user.id,
          updatedById: user.id,
        },
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'PROJECT_TASK_CREATED',
        entityType: 'ProjectTask',
        entityId: task.id,
        after: { title: task.title, status: task.status },
        ...meta,
      });
      return taskView(task);
    });
  }
  async updateTask(user: AuthUser, id: string, body: ProjectTaskUpdate, meta: AdminMeta) {
    return this.db.$transaction(async (tx) => {
      const before = await tx.projectTask.findUnique({ where: { id } });
      if (!before) throw notFound();
      const { revision, reason, dueDate, ...changes } = body;
      const changed = await tx.projectTask.updateMany({
        where: { id, revision },
        data: {
          ...changes,
          ...(dueDate !== undefined ? { dueDate: dateOf(dueDate) } : {}),
          updatedById: user.id,
          revision: { increment: 1 },
        },
      });
      if (!changed.count)
        throw new AppError('CONFLICT', 'Cette tâche a été modifiée. Rechargez le tableau.');
      const task = await tx.projectTask.findUniqueOrThrow({ where: { id } });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'PROJECT_TASK_UPDATED',
        entityType: 'ProjectTask',
        entityId: id,
        before: taskView(before),
        after: taskView(task),
        reason,
        ...meta,
      });
      return taskView(task);
    });
  }
}
function dateOf(value: string | null) {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}
function taskView(t: {
  id: string;
  module: string;
  platforms: string[];
  tags: string[];
  title: string;
  description: string;
  ownerLabel: string;
  priority: string;
  status: string;
  revision: number;
  dueDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return projectTaskSchema.parse({
    ...t,
    dueDate: t.dueDate?.toISOString().slice(0, 10) ?? null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  });
}
