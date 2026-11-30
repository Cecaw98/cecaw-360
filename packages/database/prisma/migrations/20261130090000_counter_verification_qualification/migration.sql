-- Étape 4, lot 4.1 — contre-vérification (D-022, D-024).
-- La gravité d'un écart n'est jamais déduite : elle reste vide tant que l'encadrement ne l'a pas
-- fixée. L'auteur et la date de la qualification sont conservés (l'historique est dans l'audit).
ALTER TABLE "VerificationDiscrepancy" ALTER COLUMN "severity" DROP DEFAULT;
ALTER TABLE "VerificationDiscrepancy" ALTER COLUMN "severity" DROP NOT NULL;
ALTER TABLE "VerificationDiscrepancy" ADD COLUMN "qualifiedById" UUID;
ALTER TABLE "VerificationDiscrepancy" ADD COLUMN "qualifiedAt" TIMESTAMPTZ(3);

-- Une contre-vérification est liée à une seule mission de contrôle.
CREATE UNIQUE INDEX "CounterVerification_verificationMissionId_key"
  ON "CounterVerification"("verificationMissionId");

-- Contre-vérification soumise : constats figés, aucune suppression (règles 2 et 3).
CREATE OR REPLACE FUNCTION cecaw_protect_counter_verification() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'CECAW360_VERIFICATION_FROZEN: une contre-vérification ne se supprime pas'
      USING ERRCODE = 'P0001';
  END IF;
  IF OLD.status = 'SUBMITTED' AND (
       NEW.status IS DISTINCT FROM OLD.status
       OR NEW."findingsJson" IS DISTINCT FROM OLD."findingsJson"
       OR NEW."performedAt" IS DISTINCT FROM OLD."performedAt"
       OR NEW."submittedAt" IS DISTINCT FROM OLD."submittedAt"
       OR NEW.conclusion IS DISTINCT FROM OLD.conclusion
       OR NEW."originalReportId" IS DISTINCT FROM OLD."originalReportId"
       OR NEW."originalMissionId" IS DISTINCT FROM OLD."originalMissionId"
       OR NEW."verificationMissionId" IS DISTINCT FROM OLD."verificationMissionId"
       OR NEW."supervisorId" IS DISTINCT FROM OLD."supervisorId")
  THEN
    RAISE EXCEPTION 'CECAW360_VERIFICATION_FROZEN: la contre-vérification % est soumise, ses constats sont figés',
      OLD.id
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER counter_verification_frozen
  BEFORE UPDATE OR DELETE ON "CounterVerification"
  FOR EACH ROW EXECUTE FUNCTION cecaw_protect_counter_verification();

-- Écart : le résultat de la comparaison est figé ; seules la qualification (gravité, commentaire,
-- auteur, date) et l'action liée évoluent. Aucune suppression.
CREATE OR REPLACE FUNCTION cecaw_protect_discrepancy() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'CECAW360_DISCREPANCY_FROZEN: un écart constaté ne se supprime pas'
      USING ERRCODE = 'P0001';
  END IF;
  IF NEW."counterVerificationId" IS DISTINCT FROM OLD."counterVerificationId"
     OR NEW."fieldCode" IS DISTINCT FROM OLD."fieldCode"
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW."originalValueJson" IS DISTINCT FROM OLD."originalValueJson"
     OR NEW."verifiedValueJson" IS DISTINCT FROM OLD."verifiedValueJson"
  THEN
    RAISE EXCEPTION 'CECAW360_DISCREPANCY_FROZEN: le résultat de la comparaison n''est pas modifiable'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER discrepancy_frozen
  BEFORE UPDATE OR DELETE ON "VerificationDiscrepancy"
  FOR EACH ROW EXECUTE FUNCTION cecaw_protect_discrepancy();
