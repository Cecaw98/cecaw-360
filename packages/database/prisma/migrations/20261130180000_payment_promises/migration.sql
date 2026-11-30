-- Étape 4, lot 4.3 — promesses de paiement (§4.23, D-002, D-026).

-- Une promesse au plus par mission de recouvrement (saisie dans le rapport ou séparément).
CREATE UNIQUE INDEX "PaymentPromise_sourceMissionId_key" ON "PaymentPromise"("sourceMissionId");

-- Références PRO-AAAA-NNNNNN attribuées par l'API (le seed utilise les numéros inférieurs).
CREATE SEQUENCE IF NOT EXISTS promise_reference_seq START WITH 500000 INCREMENT BY 1 NO CYCLE;

-- La promesse déclarée est un constat : jamais modifiée ni supprimée. Seul le résultat de
-- vérification peut être enregistré, une fois (D-002 : jamais par simple déclaration de l'agent).
CREATE OR REPLACE FUNCTION cecaw_protect_payment_promise() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'CECAW360_PROMISE_KEPT: une promesse de paiement ne se supprime pas'
      USING ERRCODE = 'P0001';
  END IF;
  IF NEW."debtorClientId" IS DISTINCT FROM OLD."debtorClientId"
     OR NEW."loanId" IS DISTINCT FROM OLD."loanId"
     OR NEW."agencyId" IS DISTINCT FROM OLD."agencyId"
     OR NEW."sourceMissionId" IS DISTINCT FROM OLD."sourceMissionId"
     OR NEW."recordedById" IS DISTINCT FROM OLD."recordedById"
     OR NEW."declaredAmount" IS DISTINCT FROM OLD."declaredAmount"
     OR NEW."promisedDate" IS DISTINCT FROM OLD."promisedDate"
     OR NEW.reference IS DISTINCT FROM OLD.reference
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
     OR (OLD."verificationOutcome" IS NOT NULL AND (
          NEW."verificationOutcome" IS DISTINCT FROM OLD."verificationOutcome"
          OR NEW."verifiedPaymentAmount" IS DISTINCT FROM OLD."verifiedPaymentAmount"
          OR NEW."verifiedAt" IS DISTINCT FROM OLD."verifiedAt"
          OR NEW."verifiedById" IS DISTINCT FROM OLD."verifiedById"
          OR NEW."verificationSource" IS DISTINCT FROM OLD."verificationSource"))
  THEN
    RAISE EXCEPTION 'CECAW360_PROMISE_KEPT: la promesse % est figée (seule une première vérification est permise)',
      OLD.id
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payment_promise_kept
  BEFORE UPDATE OR DELETE ON "PaymentPromise"
  FOR EACH ROW EXECUTE FUNCTION cecaw_protect_payment_promise();
