-- D-041 : garanties et cautions déclarées sur le terrain (sourceSystem CECAW360) et importées.
-- Migration additive : colonnes facultatives, aucune donnée modifiée ni supprimée.
ALTER TABLE "GuaranteeReference"
  ADD COLUMN "declaredById" UUID,
  ADD COLUMN "recordedAtDevice" TIMESTAMPTZ(3),
  ADD COLUMN "receivedAtServer" TIMESTAMPTZ(3),
  ADD COLUMN "syncedAtServer" TIMESTAMPTZ(3);
ALTER TABLE "GuaranteeReference"
  ADD CONSTRAINT "GuaranteeReference_declaredById_fkey" FOREIGN KEY ("declaredById")
  REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GuarantorReference"
  ADD COLUMN "snapshotAt" TIMESTAMPTZ(3),
  ADD COLUMN "declaredById" UUID,
  ADD COLUMN "recordedAtDevice" TIMESTAMPTZ(3),
  ADD COLUMN "receivedAtServer" TIMESTAMPTZ(3),
  ADD COLUMN "syncedAtServer" TIMESTAMPTZ(3);
ALTER TABLE "GuarantorReference"
  ADD CONSTRAINT "GuarantorReference_declaredById_fkey" FOREIGN KEY ("declaredById")
  REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permission de saisie, dans l'agence du crédit (D-041).
INSERT INTO "Permission" (id, code, resource, action, scope)
VALUES (gen_random_uuid(), 'guarantee:create:AGENCY', 'guarantee', 'create', 'AGENCY')
ON CONFLICT (code) DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r.id, p.id FROM "Role" r JOIN "Permission" p ON p.code = 'guarantee:create:AGENCY'
WHERE r.code IN ('AGENT_TERRAIN', 'SUPERVISEUR', 'CHEF_AGENCE', 'ADMIN_IT')
ON CONFLICT DO NOTHING;
