-- Étape 5, lot 5.2 — import contrôlé des référentiels (F-024, T11, D-029).

-- Agence de la ligne rejetée, quand elle est identifiable : un rejet (qui peut contenir des
-- données personnelles) n'est montré qu'aux utilisateurs dont le périmètre couvre cette agence.
ALTER TABLE "ImportReject" ADD COLUMN "agencyId" UUID;
CREATE INDEX "ImportReject_agencyId_idx" ON "ImportReject"("agencyId");

-- Les rejets sont la trace d'un import : jamais modifiés ni supprimés.
CREATE OR REPLACE FUNCTION cecaw_import_reject_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'CECAW360_IMPORT_REJECT_KEPT: un rejet d''import ne se modifie ni ne se supprime'
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER import_reject_append_only
  BEFORE UPDATE OR DELETE ON "ImportReject"
  FOR EACH ROW EXECUTE FUNCTION cecaw_import_reject_append_only();
