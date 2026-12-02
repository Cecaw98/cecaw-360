CREATE TABLE "ProjectTask" (
 "id" UUID PRIMARY KEY, "title" VARCHAR(200) NOT NULL, "description" TEXT NOT NULL DEFAULT '',
 "ownerLabel" VARCHAR(120) NOT NULL DEFAULT '', "status" VARCHAR(20) NOT NULL DEFAULT 'TODO',
 "priority" VARCHAR(10) NOT NULL DEFAULT 'NORMAL', "dueDate" DATE,
 "revision" INTEGER NOT NULL DEFAULT 1, "idempotencyKey" UUID NOT NULL,
 "creationHash" VARCHAR(64) NOT NULL, "createdById" UUID NOT NULL, "updatedById" UUID NOT NULL,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL,
 CONSTRAINT "ProjectTask_status_check" CHECK ("status" IN ('TODO','IN_PROGRESS','REVIEW','BLOCKED','DONE')),
 CONSTRAINT "ProjectTask_priority_check" CHECK ("priority" IN ('LOW','NORMAL','HIGH','URGENT')),
 CONSTRAINT "ProjectTask_revision_check" CHECK ("revision" > 0)
);
CREATE UNIQUE INDEX "ProjectTask_idempotencyKey_key" ON "ProjectTask"("idempotencyKey");
CREATE INDEX "ProjectTask_status_createdAt_idx" ON "ProjectTask"("status", "createdAt");

INSERT INTO "Permission" ("id", "code", "resource", "action", "scope") VALUES
 ('b67c103e-8713-487e-af50-6e37ab273001','project:read:GLOBAL','project','read','GLOBAL'),
 ('b67c103e-8713-487e-af50-6e37ab273002','project:manage:GLOBAL','project','manage','GLOBAL')
ON CONFLICT ("code") DO NOTHING;
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r CROSS JOIN "Permission" p
WHERE r."code" IN ('ADMIN_IT', 'ADMIN_FONCTIONNEL') AND p."resource" = 'project'
ON CONFLICT DO NOTHING;
