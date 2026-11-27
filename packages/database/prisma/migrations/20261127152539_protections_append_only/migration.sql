-- CECAW 360 — Protections en écriture au niveau de la base (règle 2, §4.18).
--
-- Ces triggers complètent les contrôles de l'API : même une requête SQL directe ne peut ni
-- modifier ni supprimer les versions de rapport, addenda, historiques et événements d'audit,
-- ni altérer un rapport soumis.
--
-- Limites connues (documentées dans docs/security/SECURITY_NOTES.md) :
-- - TRUNCATE ne déclenche pas les triggers de ligne ;
-- - le propriétaire des tables peut désactiver un trigger. Avant une utilisation réelle, séparer
--   le rôle propriétaire (migrations) du rôle d'exécution de l'API.

-- ---------------------------------------------------------------------------------------------
-- 1. Tables en ajout seul
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION cecaw_forbid_modification() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'CECAW360_APPEND_ONLY: la table % est en ajout seul, opération % refusée',
    TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER report_version_append_only
  BEFORE UPDATE OR DELETE ON "ReportVersion"
  FOR EACH ROW EXECUTE FUNCTION cecaw_forbid_modification();

CREATE TRIGGER report_addendum_append_only
  BEFORE UPDATE OR DELETE ON "ReportAddendum"
  FOR EACH ROW EXECUTE FUNCTION cecaw_forbid_modification();

CREATE TRIGGER audit_event_append_only
  BEFORE UPDATE OR DELETE ON "AuditEvent"
  FOR EACH ROW EXECUTE FUNCTION cecaw_forbid_modification();

CREATE TRIGGER location_history_append_only
  BEFORE UPDATE OR DELETE ON "LocationHistory"
  FOR EACH ROW EXECUTE FUNCTION cecaw_forbid_modification();

CREATE TRIGGER mission_status_history_append_only
  BEFORE UPDATE OR DELETE ON "MissionStatusHistory"
  FOR EACH ROW EXECUTE FUNCTION cecaw_forbid_modification();

CREATE TRIGGER follow_up_action_event_append_only
  BEFORE UPDATE OR DELETE ON "FollowUpActionEvent"
  FOR EACH ROW EXECUTE FUNCTION cecaw_forbid_modification();

-- ---------------------------------------------------------------------------------------------
-- 2. Rapport soumis = figé
--    Seules la revue hiérarchique (verificationStatus, verificationReason) et la date de
--    synchronisation, si elle n'était pas encore renseignée, restent modifiables.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION cecaw_protect_submitted_report() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'SUBMITTED' THEN
      RAISE EXCEPTION 'CECAW360_REPORT_FROZEN: un rapport soumis ne peut pas être supprimé'
        USING ERRCODE = 'P0001';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'SUBMITTED' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW."payloadJson" IS DISTINCT FROM OLD."payloadJson"
       OR NEW."missionId" IS DISTINCT FROM OLD."missionId"
       OR NEW."visitId" IS DISTINCT FROM OLD."visitId"
       OR NEW."authorId" IS DISTINCT FROM OLD."authorId"
       OR NEW."formTemplateId" IS DISTINCT FROM OLD."formTemplateId"
       OR NEW."formVersion" IS DISTINCT FROM OLD."formVersion"
       OR NEW."startedAtDevice" IS DISTINCT FROM OLD."startedAtDevice"
       OR NEW."recordedAtDevice" IS DISTINCT FROM OLD."recordedAtDevice"
       OR NEW."submittedAtServer" IS DISTINCT FROM OLD."submittedAtServer"
       OR (OLD."syncedAtServer" IS NOT NULL AND NEW."syncedAtServer" IS DISTINCT FROM OLD."syncedAtServer")
       OR NEW."offlineFlag" IS DISTINCT FROM OLD."offlineFlag"
       OR NEW."gpsCoherenceStatus" IS DISTINCT FROM OLD."gpsCoherenceStatus"
       OR NEW."gpsCoherenceExplanation" IS DISTINCT FROM OLD."gpsCoherenceExplanation"
       OR NEW."distanceMeters" IS DISTINCT FROM OLD."distanceMeters"
       OR NEW."immutableHash" IS DISTINCT FROM OLD."immutableHash"
       OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
    THEN
      RAISE EXCEPTION 'CECAW360_REPORT_FROZEN: le rapport % est soumis, son contenu est figé (utiliser un addendum)',
        OLD.id
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER report_frozen_after_submission
  BEFORE UPDATE OR DELETE ON "Report"
  FOR EACH ROW EXECUTE FUNCTION cecaw_protect_submitted_report();

-- ---------------------------------------------------------------------------------------------
-- 3. Preuves : empreinte et fichier jamais modifiés ; pas de suppression une fois le rapport soumis
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION cecaw_protect_evidence() RETURNS trigger AS $$
DECLARE
  frozen boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM "Report" r WHERE r.id = OLD."reportId" AND r.status = 'SUBMITTED')
    INTO frozen;

  IF TG_OP = 'DELETE' THEN
    IF frozen THEN
      RAISE EXCEPTION 'CECAW360_EVIDENCE_FROZEN: preuve rattachée à un rapport soumis, suppression refusée'
        USING ERRCODE = 'P0001';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.sha256 IS DISTINCT FROM OLD.sha256
     OR NEW."storageKey" IS DISTINCT FROM OLD."storageKey"
     OR NEW."sizeBytes" IS DISTINCT FROM OLD."sizeBytes"
     OR NEW."mimeType" IS DISTINCT FROM OLD."mimeType"
     OR NEW."uploadedAtServer" IS DISTINCT FROM OLD."uploadedAtServer"
     OR NEW."uploadedById" IS DISTINCT FROM OLD."uploadedById"
     OR (frozen AND NEW."reportId" IS DISTINCT FROM OLD."reportId")
  THEN
    RAISE EXCEPTION 'CECAW360_EVIDENCE_FROZEN: les métadonnées d''une preuve ne sont pas modifiables'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER evidence_protected
  BEFORE UPDATE OR DELETE ON "Evidence"
  FOR EACH ROW EXECUTE FUNCTION cecaw_protect_evidence();
