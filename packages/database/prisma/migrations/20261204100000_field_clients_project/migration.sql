-- Nouvelle consultation terrain : agence explicitement autorisée, jamais GLOBAL.
INSERT INTO "Permission" ("id","code","resource","action","scope")
SELECT gen_random_uuid(), v.code, v.resource, v.action, 'AGENCY'::"PermissionScope" FROM (VALUES
 ('client:read:AGENCY','client','read'),('loan:read:AGENCY','loan','read'),('guarantee:read:AGENCY','guarantee','read'),('location:read:AGENCY','location','read'),('location:create:AGENCY','location','create')
) AS v(code,resource,action) ON CONFLICT ("code") DO NOTHING;
DELETE FROM "RolePermission" rp USING "Role" r,"Permission" p WHERE rp."roleId"=r.id AND rp."permissionId"=p.id AND r.code='AGENT_TERRAIN' AND p.code IN ('client:read:OWN','location:read:OWN','location:create:OWN');
INSERT INTO "RolePermission" ("roleId","permissionId") SELECT r.id,p.id FROM "Role" r CROSS JOIN "Permission" p WHERE r.code='AGENT_TERRAIN' AND p.code IN ('client:read:AGENCY','loan:read:AGENCY','guarantee:read:AGENCY','location:read:AGENCY','location:create:AGENCY') ON CONFLICT DO NOTHING;
ALTER TABLE "ProjectTask" ADD COLUMN "module" VARCHAR(80) NOT NULL DEFAULT 'Général', ADD COLUMN "platforms" TEXT[] NOT NULL DEFAULT ARRAY['TRANSVERSE']::TEXT[], ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
