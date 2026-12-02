-- D-042 : consultation des positions ponctuelles des agents (dernière position, parcours
-- reconstitué), réservée à l'encadrement, dans les agences attribuées. Migration additive.
INSERT INTO "Permission" (id, code, resource, action, scope)
VALUES (gen_random_uuid(), 'field_position:read:AGENCY', 'field_position', 'read', 'AGENCY')
ON CONFLICT (code) DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r.id, p.id FROM "Role" r JOIN "Permission" p ON p.code = 'field_position:read:AGENCY'
WHERE r.code IN ('SUPERVISEUR', 'CHEF_AGENCE', 'DIRECTION_GENERALE', 'ADMIN_IT')
ON CONFLICT DO NOTHING;

-- Index de lecture des relevés ponctuels par agent et par heure du terminal.
CREATE INDEX IF NOT EXISTS "Evidence_uploadedById_capturedAtDevice_idx"
  ON "Evidence" ("uploadedById", "capturedAtDevice");
