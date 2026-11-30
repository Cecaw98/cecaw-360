-- Étape 4, lot 4.2 — actions de suivi, échéances, relances et escalades (§4.20, F-016, F-017,
-- D-021, D-025).

-- Rapport d'origine : une seule action créée automatiquement par rapport soumis (idempotence).
ALTER TABLE "FollowUpAction" ADD COLUMN "sourceReportId" UUID;
CREATE UNIQUE INDEX "FollowUpAction_sourceReportId_key" ON "FollowUpAction"("sourceReportId");
-- Trois horodatages pour la réalisation (règle 5) : début, fin saisie sur le terminal, réception.
ALTER TABLE "FollowUpAction" ADD COLUMN "startedAt" TIMESTAMPTZ(3);
ALTER TABLE "FollowUpAction" ADD COLUMN "completedAtDevice" TIMESTAMPTZ(3);
ALTER TABLE "FollowUpAction" ADD COLUMN "completedReceivedAt" TIMESTAMPTZ(3);
ALTER TABLE "FollowUpAction" ADD COLUMN "completionNote" TEXT;
-- Relance et escalade (F-017).
ALTER TABLE "FollowUpAction" ADD COLUMN "lastReminderAt" TIMESTAMPTZ(3);
ALTER TABLE "FollowUpAction" ADD COLUMN "escalatedAt" TIMESTAMPTZ(3);
ALTER TABLE "FollowUpAction" ADD COLUMN "escalatedById" UUID;

-- Nature de l'événement d'historique (création, démarrage, relance, escalade…).
ALTER TABLE "FollowUpActionEvent" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'STATUS';

-- Références ACT-AAAA-NNNNNN attribuées par l'API (le seed utilise les numéros inférieurs).
CREATE SEQUENCE IF NOT EXISTS action_reference_seq START WITH 500000 INCREMENT BY 1 NO CYCLE;

-- Une action n'est jamais supprimée : elle se clôt avec un motif (§4.18, règle 2).
CREATE OR REPLACE FUNCTION cecaw_forbid_action_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'CECAW360_ACTION_KEPT: une action de suivi ne se supprime pas, elle se clôt avec un motif'
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER follow_up_action_no_delete
  BEFORE DELETE ON "FollowUpAction"
  FOR EACH ROW EXECUTE FUNCTION cecaw_forbid_action_delete();
