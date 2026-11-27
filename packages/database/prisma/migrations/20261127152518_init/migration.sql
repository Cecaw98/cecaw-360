-- CreateEnum
CREATE TYPE "RoleCode" AS ENUM ('AGENT_TERRAIN', 'SUPERVISEUR', 'CHEF_AGENCE', 'RESPONSABLE_REGIONAL', 'RECOUVREMENT', 'CONTROLE_AUDIT', 'DIRECTION_GENERALE', 'ADMIN_FONCTIONNEL', 'ADMIN_IT');

-- CreateEnum
CREATE TYPE "PermissionScope" AS ENUM ('OWN', 'AGENCY', 'GLOBAL');

-- CreateEnum
CREATE TYPE "MissionDomain" AS ENUM ('PROSPECTION', 'CREDIT', 'RECOVERY', 'GUARANTEE', 'MOBILE_SAVINGS', 'CONTROL');

-- CreateEnum
CREATE TYPE "MissionStatus" AS ENUM ('DRAFT', 'PLANNED', 'DECLARED', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'REPORT_SUBMITTED', 'CLOSED', 'POSTPONED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MissionPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "MissionTargetType" AS ENUM ('PROSPECT', 'CLIENT', 'LOAN', 'GUARANTEE', 'GUARANTOR', 'LOCATION', 'AGENT', 'MISSION');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "ReportReviewStatus" AS ENUM ('NOT_REVIEWED', 'REVIEWED', 'COUNTER_VERIFIED', 'REQUIRES_REVIEW');

-- CreateEnum
CREATE TYPE "GpsCoherenceStatus" AS ENUM ('ON_SITE_COHERENT', 'OFF_SITE_REVIEW', 'LATE_REPORT', 'GPS_UNAVAILABLE', 'GPS_INACCURATE', 'REFERENCE_UNVERIFIED', 'REQUIRES_REVIEW');

-- CreateEnum
CREATE TYPE "ReportVersionKind" AS ENUM ('INITIAL', 'ADDENDUM');

-- CreateEnum
CREATE TYPE "ProspectStatus" AS ENUM ('NEW', 'CONTACTED', 'HOT', 'WARM', 'COLD', 'CONVERTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SourceSystem" AS ENUM ('CLOUDBANK', 'AUXOBANK', 'CECAW360');

-- CreateEnum
CREATE TYPE "CrossReferenceMatchStatus" AS ENUM ('PROPOSED', 'VALIDATED', 'REJECTED');

-- CreateEnum
CREATE TYPE "LocationOwnerType" AS ENUM ('PROSPECT', 'CLIENT', 'GUARANTEE', 'GUARANTOR');

-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('HOME', 'BUSINESS', 'GUARANTEE', 'GUARANTOR_HOME', 'VISIT_SITE', 'OTHER');

-- CreateEnum
CREATE TYPE "LocationVerificationStatus" AS ENUM ('DECLARED', 'VISITED', 'VERIFIED', 'DISPUTED', 'OBSOLETE');

-- CreateEnum
CREATE TYPE "EvidenceType" AS ENUM ('PHOTO', 'DOCUMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "CounterVerificationStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "DiscrepancyKind" AS ENUM ('CONCORDANT', 'DIVERGENT', 'NON_VERIFIABLE', 'INCOMPLET');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "ActionStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'VERIFIED', 'CLOSED', 'OVERDUE');

-- CreateEnum
CREATE TYPE "PromiseVerificationOutcome" AS ENUM ('HONORED', 'PARTIALLY_HONORED', 'NOT_HONORED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('PREVIEWED', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "TourStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Region" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Region_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Agency" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "regionId" UUID NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Agency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Zone" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "agencyId" UUID NOT NULL,
    "description" TEXT,
    "polygonGeoJson" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Zone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "passwordHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "agencyId" UUID,
    "supervisorId" UUID,
    "lastLoginAt" TIMESTAMPTZ(3),
    "passwordChangedAt" TIMESTAMPTZ(3),
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "archivedAt" TIMESTAMPTZ(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" UUID NOT NULL,
    "code" "RoleCode" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Permission" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "scope" "PermissionScope" NOT NULL,

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserRole" (
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "assignedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedById" UUID,

    CONSTRAINT "UserRole_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "roleId" UUID NOT NULL,
    "permissionId" UUID NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateTable
CREATE TABLE "UserAgencyScope" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "agencyId" UUID NOT NULL,
    "validFrom" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validTo" TIMESTAMPTZ(3),

    CONSTRAINT "UserAgencyScope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshSession" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "familyId" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" TEXT,
    "replacedById" UUID,
    "deviceId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMPTZ(3),

    CONSTRAINT "RefreshSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceRegistration" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "deviceId" TEXT NOT NULL,
    "deviceName" TEXT,
    "platform" TEXT,
    "lastSeenAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientReference" (
    "id" UUID NOT NULL,
    "sourceSystem" "SourceSystem" NOT NULL,
    "sourceClientId" TEXT NOT NULL,
    "agencyId" UUID NOT NULL,
    "displayName" TEXT NOT NULL,
    "clientType" TEXT NOT NULL,
    "phone" TEXT,
    "status" TEXT NOT NULL,
    "assignedAgentId" UUID,
    "sourceSnapshotAt" TIMESTAMPTZ(3),
    "importBatchId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClientReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prospect" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "businessName" TEXT,
    "phone" TEXT,
    "activity" TEXT,
    "interest" TEXT,
    "qualification" TEXT,
    "agencyId" UUID NOT NULL,
    "assignedAgentId" UUID,
    "status" "ProspectStatus" NOT NULL DEFAULT 'NEW',
    "convertedClientId" UUID,
    "convertedAt" TIMESTAMPTZ(3),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "archivedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Prospect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientCrossReference" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "sourceSystem" "SourceSystem" NOT NULL,
    "externalClientId" TEXT NOT NULL,
    "matchStatus" "CrossReferenceMatchStatus" NOT NULL DEFAULT 'PROPOSED',
    "validatedById" UUID,
    "validatedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientCrossReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanReference" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "sourceSystem" "SourceSystem" NOT NULL,
    "sourceLoanId" TEXT NOT NULL,
    "agencyId" UUID NOT NULL,
    "outstandingBalance" DECIMAL(18,2) NOT NULL,
    "loanStatus" TEXT NOT NULL,
    "daysPastDue" INTEGER NOT NULL DEFAULT 0,
    "snapshotAt" TIMESTAMPTZ(3) NOT NULL,
    "importBatchId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "LoanReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DebtorSnapshot" (
    "id" UUID NOT NULL,
    "snapshotDate" DATE NOT NULL,
    "clientId" UUID NOT NULL,
    "loanId" UUID NOT NULL,
    "agencyId" UUID NOT NULL,
    "overdueAmount" DECIMAL(18,2) NOT NULL,
    "daysPastDue" INTEGER NOT NULL,
    "classification" TEXT NOT NULL,
    "sourceSystem" "SourceSystem" NOT NULL,
    "importBatchId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DebtorSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuaranteeReference" (
    "id" UUID NOT NULL,
    "sourceSystem" "SourceSystem" NOT NULL,
    "sourceGuaranteeId" TEXT NOT NULL,
    "loanId" UUID NOT NULL,
    "ownerClientId" UUID,
    "guaranteeType" TEXT NOT NULL,
    "description" TEXT,
    "addressText" TEXT,
    "snapshotAt" TIMESTAMPTZ(3) NOT NULL,
    "importBatchId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuaranteeReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuarantorReference" (
    "id" UUID NOT NULL,
    "sourceSystem" "SourceSystem" NOT NULL,
    "sourceGuarantorId" TEXT NOT NULL,
    "loanId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "description" TEXT,
    "importBatchId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuarantorReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" UUID NOT NULL,
    "ownerType" "LocationOwnerType" NOT NULL,
    "ownerId" UUID NOT NULL,
    "agencyId" UUID NOT NULL,
    "locationType" "LocationType" NOT NULL,
    "description" TEXT,
    "addressText" TEXT,
    "neighborhood" TEXT,
    "city" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "accuracyMeters" DOUBLE PRECISION,
    "verificationStatus" "LocationVerificationStatus" NOT NULL DEFAULT 'DECLARED',
    "verifiedAt" TIMESTAMPTZ(3),
    "verifiedById" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationHistory" (
    "id" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "previousLatitude" DOUBLE PRECISION,
    "previousLongitude" DOUBLE PRECISION,
    "newLatitude" DOUBLE PRECISION,
    "newLongitude" DOUBLE PRECISION,
    "accuracyMeters" DOUBLE PRECISION,
    "previousStatus" "LocationVerificationStatus",
    "newStatus" "LocationVerificationStatus",
    "reason" TEXT NOT NULL,
    "changedById" UUID NOT NULL,
    "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormTemplate" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "schemaJson" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FormTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionType" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "domain" "MissionDomain" NOT NULL,
    "requiresGps" BOOLEAN NOT NULL DEFAULT true,
    "requiresPhoto" BOOLEAN NOT NULL DEFAULT false,
    "requiresSupervisorReview" BOOLEAN NOT NULL DEFAULT false,
    "spontaneousAllowed" BOOLEAN NOT NULL DEFAULT false,
    "formTemplateId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MissionType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mission" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "missionTypeId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "agencyId" UUID NOT NULL,
    "zoneId" UUID,
    "targetType" "MissionTargetType" NOT NULL,
    "targetId" UUID NOT NULL,
    "locationId" UUID,
    "assignedToId" UUID,
    "plannedById" UUID,
    "scheduledStartAt" TIMESTAMPTZ(3),
    "scheduledEndAt" TIMESTAMPTZ(3),
    "priority" "MissionPriority" NOT NULL DEFAULT 'NORMAL',
    "status" "MissionStatus" NOT NULL DEFAULT 'DRAFT',
    "spontaneous" BOOLEAN NOT NULL DEFAULT false,
    "spontaneousReason" TEXT,
    "cancellationReason" TEXT,
    "postponedReason" TEXT,
    "duplicateJustification" TEXT,
    "parentMissionId" UUID,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Mission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionAssignment" (
    "id" UUID NOT NULL,
    "missionId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "assignedById" UUID NOT NULL,
    "assignedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(3),
    "reason" TEXT,

    CONSTRAINT "MissionAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionStatusHistory" (
    "id" UUID NOT NULL,
    "missionId" UUID NOT NULL,
    "fromStatus" "MissionStatus",
    "toStatus" "MissionStatus" NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "changedById" UUID NOT NULL,
    "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "previousScheduledStartAt" TIMESTAMPTZ(3),
    "newScheduledStartAt" TIMESTAMPTZ(3),

    CONSTRAINT "MissionStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tour" (
    "id" UUID NOT NULL,
    "agencyId" UUID NOT NULL,
    "assignedAgentId" UUID NOT NULL,
    "plannedDate" DATE NOT NULL,
    "status" "TourStatus" NOT NULL DEFAULT 'PLANNED',
    "description" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Tour_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TourStop" (
    "id" UUID NOT NULL,
    "tourId" UUID NOT NULL,
    "missionId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "plannedArrivalAt" TIMESTAMPTZ(3),

    CONSTRAINT "TourStop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Visit" (
    "id" UUID NOT NULL,
    "missionId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "checkInAtDevice" TIMESTAMPTZ(3),
    "checkInReceivedAtServer" TIMESTAMPTZ(3),
    "checkInLatitude" DOUBLE PRECISION,
    "checkInLongitude" DOUBLE PRECISION,
    "checkInAccuracyMeters" DOUBLE PRECISION,
    "checkOutAtDevice" TIMESTAMPTZ(3),
    "checkOutReceivedAtServer" TIMESTAMPTZ(3),
    "checkOutLatitude" DOUBLE PRECISION,
    "checkOutLongitude" DOUBLE PRECISION,
    "checkOutAccuracyMeters" DOUBLE PRECISION,
    "offlineFlag" BOOLEAN NOT NULL DEFAULT false,
    "deviceId" TEXT,
    "visitOutcome" TEXT,
    "contactAttempted" BOOLEAN NOT NULL DEFAULT false,
    "contactEffective" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Visit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" UUID NOT NULL,
    "missionId" UUID NOT NULL,
    "visitId" UUID,
    "authorId" UUID NOT NULL,
    "formTemplateId" UUID NOT NULL,
    "formVersion" INTEGER NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "payloadJson" JSONB,
    "startedAtDevice" TIMESTAMPTZ(3),
    "recordedAtDevice" TIMESTAMPTZ(3),
    "submittedAtServer" TIMESTAMPTZ(3),
    "syncedAtServer" TIMESTAMPTZ(3),
    "offlineFlag" BOOLEAN NOT NULL DEFAULT false,
    "gpsCoherenceStatus" "GpsCoherenceStatus",
    "gpsCoherenceExplanation" TEXT,
    "distanceMeters" DOUBLE PRECISION,
    "verificationStatus" "ReportReviewStatus" NOT NULL DEFAULT 'NOT_REVIEWED',
    "verificationReason" TEXT,
    "immutableHash" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportVersion" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "hash" TEXT NOT NULL,
    "kind" "ReportVersionKind" NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportAddendum" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "changesJson" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportAddendum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evidence" (
    "id" UUID NOT NULL,
    "reportId" UUID,
    "visitId" UUID,
    "evidenceType" "EvidenceType" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "capturedAtDevice" TIMESTAMPTZ(3),
    "uploadedAtServer" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "accuracyMeters" DOUBLE PRECISION,
    "uploadedById" UUID NOT NULL,

    CONSTRAINT "Evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CounterVerification" (
    "id" UUID NOT NULL,
    "originalMissionId" UUID NOT NULL,
    "originalReportId" UUID NOT NULL,
    "verificationMissionId" UUID,
    "supervisorId" UUID NOT NULL,
    "status" "CounterVerificationStatus" NOT NULL DEFAULT 'DRAFT',
    "findingsJson" JSONB,
    "performedAt" TIMESTAMPTZ(3),
    "submittedAt" TIMESTAMPTZ(3),
    "conclusion" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CounterVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationDiscrepancy" (
    "id" UUID NOT NULL,
    "counterVerificationId" UUID NOT NULL,
    "fieldCode" TEXT NOT NULL,
    "kind" "DiscrepancyKind" NOT NULL,
    "originalValueJson" JSONB,
    "verifiedValueJson" JSONB,
    "severity" "Severity" NOT NULL DEFAULT 'LOW',
    "comment" TEXT,
    "actionId" UUID,

    CONSTRAINT "VerificationDiscrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUpAction" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "missionId" UUID,
    "agencyId" UUID NOT NULL,
    "clientId" UUID,
    "debtorId" UUID,
    "assignedToId" UUID NOT NULL,
    "actionType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "ActionStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "MissionPriority" NOT NULL DEFAULT 'NORMAL',
    "completedAt" TIMESTAMPTZ(3),
    "verifiedAt" TIMESTAMPTZ(3),
    "verifiedById" UUID,
    "closureReason" TEXT,
    "completionEvidenceId" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FollowUpAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUpActionEvent" (
    "id" UUID NOT NULL,
    "actionId" UUID NOT NULL,
    "fromStatus" "ActionStatus",
    "toStatus" "ActionStatus" NOT NULL,
    "comment" TEXT,
    "changedById" UUID NOT NULL,
    "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollowUpActionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentPromise" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "debtorClientId" UUID NOT NULL,
    "loanId" UUID,
    "agencyId" UUID NOT NULL,
    "sourceMissionId" UUID NOT NULL,
    "recordedById" UUID NOT NULL,
    "declaredAmount" DECIMAL(18,2) NOT NULL,
    "promisedDate" DATE NOT NULL,
    "verificationOutcome" "PromiseVerificationOutcome",
    "verifiedPaymentAmount" DECIMAL(18,2),
    "verifiedAt" TIMESTAMPTZ(3),
    "verifiedById" UUID,
    "verificationSource" TEXT,
    "verificationComment" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PaymentPromise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "sequence" BIGSERIAL NOT NULL,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "agencyId" UUID,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "reason" TEXT,
    "requestId" TEXT,
    "ipAddress" TEXT,
    "deviceId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventHash" TEXT NOT NULL,
    "previousEventHash" TEXT,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" UUID NOT NULL,
    "sourceSystem" "SourceSystem" NOT NULL,
    "entityType" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "snapshotDate" DATE NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "rejectedCount" INTEGER NOT NULL DEFAULT 0,
    "status" "ImportStatus" NOT NULL,
    "createdById" UUID,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportReject" (
    "id" UUID NOT NULL,
    "importBatchId" UUID NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "errorCode" TEXT NOT NULL,
    "errorMessage" TEXT NOT NULL,
    "payloadJson" JSONB,

    CONSTRAINT "ImportReject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiDefinition" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "numeratorDefinition" TEXT NOT NULL,
    "denominatorDefinition" TEXT NOT NULL,
    "sourceDescription" TEXT NOT NULL,
    "refreshFrequency" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "KpiDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThresholdSetting" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "provisional" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ThresholdSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "relatedEntityType" TEXT,
    "relatedEntityId" TEXT,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "responseStatus" INTEGER NOT NULL,
    "responseBody" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Region_code_key" ON "Region"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Agency_code_key" ON "Agency"("code");

-- CreateIndex
CREATE INDEX "Agency_regionId_idx" ON "Agency"("regionId");

-- CreateIndex
CREATE UNIQUE INDEX "Zone_code_key" ON "Zone"("code");

-- CreateIndex
CREATE INDEX "Zone_agencyId_idx" ON "Zone"("agencyId");

-- CreateIndex
CREATE UNIQUE INDEX "User_employeeCode_key" ON "User"("employeeCode");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_agencyId_idx" ON "User"("agencyId");

-- CreateIndex
CREATE INDEX "User_supervisorId_idx" ON "User"("supervisorId");

-- CreateIndex
CREATE UNIQUE INDEX "Role_code_key" ON "Role"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Permission_code_key" ON "Permission"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Permission_resource_action_scope_key" ON "Permission"("resource", "action", "scope");

-- CreateIndex
CREATE INDEX "UserRole_roleId_idx" ON "UserRole"("roleId");

-- CreateIndex
CREATE INDEX "RolePermission_permissionId_idx" ON "RolePermission"("permissionId");

-- CreateIndex
CREATE INDEX "UserAgencyScope_agencyId_idx" ON "UserAgencyScope"("agencyId");

-- CreateIndex
CREATE UNIQUE INDEX "UserAgencyScope_userId_agencyId_validFrom_key" ON "UserAgencyScope"("userId", "agencyId", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshSession_tokenHash_key" ON "RefreshSession"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshSession_userId_idx" ON "RefreshSession"("userId");

-- CreateIndex
CREATE INDEX "RefreshSession_familyId_idx" ON "RefreshSession"("familyId");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceRegistration_userId_deviceId_key" ON "DeviceRegistration"("userId", "deviceId");

-- CreateIndex
CREATE INDEX "ClientReference_agencyId_idx" ON "ClientReference"("agencyId");

-- CreateIndex
CREATE INDEX "ClientReference_assignedAgentId_idx" ON "ClientReference"("assignedAgentId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientReference_sourceSystem_sourceClientId_key" ON "ClientReference"("sourceSystem", "sourceClientId");

-- CreateIndex
CREATE UNIQUE INDEX "Prospect_reference_key" ON "Prospect"("reference");

-- CreateIndex
CREATE INDEX "Prospect_agencyId_status_idx" ON "Prospect"("agencyId", "status");

-- CreateIndex
CREATE INDEX "Prospect_assignedAgentId_idx" ON "Prospect"("assignedAgentId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientCrossReference_sourceSystem_externalClientId_clientId_key" ON "ClientCrossReference"("sourceSystem", "externalClientId", "clientId");

-- CreateIndex
CREATE INDEX "LoanReference_clientId_idx" ON "LoanReference"("clientId");

-- CreateIndex
CREATE INDEX "LoanReference_agencyId_idx" ON "LoanReference"("agencyId");

-- CreateIndex
CREATE UNIQUE INDEX "LoanReference_sourceSystem_sourceLoanId_key" ON "LoanReference"("sourceSystem", "sourceLoanId");

-- CreateIndex
CREATE INDEX "DebtorSnapshot_snapshotDate_agencyId_clientId_idx" ON "DebtorSnapshot"("snapshotDate", "agencyId", "clientId");

-- CreateIndex
CREATE INDEX "DebtorSnapshot_clientId_idx" ON "DebtorSnapshot"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "DebtorSnapshot_snapshotDate_loanId_key" ON "DebtorSnapshot"("snapshotDate", "loanId");

-- CreateIndex
CREATE INDEX "GuaranteeReference_loanId_idx" ON "GuaranteeReference"("loanId");

-- CreateIndex
CREATE UNIQUE INDEX "GuaranteeReference_sourceSystem_sourceGuaranteeId_key" ON "GuaranteeReference"("sourceSystem", "sourceGuaranteeId");

-- CreateIndex
CREATE INDEX "GuarantorReference_loanId_idx" ON "GuarantorReference"("loanId");

-- CreateIndex
CREATE UNIQUE INDEX "GuarantorReference_sourceSystem_sourceGuarantorId_key" ON "GuarantorReference"("sourceSystem", "sourceGuarantorId");

-- CreateIndex
CREATE INDEX "Location_ownerType_ownerId_idx" ON "Location"("ownerType", "ownerId");

-- CreateIndex
CREATE INDEX "Location_agencyId_idx" ON "Location"("agencyId");

-- CreateIndex
CREATE INDEX "LocationHistory_locationId_changedAt_idx" ON "LocationHistory"("locationId", "changedAt");

-- CreateIndex
CREATE UNIQUE INDEX "FormTemplate_code_version_key" ON "FormTemplate"("code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "MissionType_code_key" ON "MissionType"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Mission_reference_key" ON "Mission"("reference");

-- CreateIndex
CREATE INDEX "Mission_agencyId_status_scheduledStartAt_idx" ON "Mission"("agencyId", "status", "scheduledStartAt");

-- CreateIndex
CREATE INDEX "Mission_assignedToId_status_scheduledStartAt_idx" ON "Mission"("assignedToId", "status", "scheduledStartAt");

-- CreateIndex
CREATE INDEX "Mission_targetType_targetId_idx" ON "Mission"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "Mission_scheduledStartAt_idx" ON "Mission"("scheduledStartAt");

-- CreateIndex
CREATE INDEX "MissionAssignment_missionId_assignedAt_idx" ON "MissionAssignment"("missionId", "assignedAt");

-- CreateIndex
CREATE INDEX "MissionAssignment_agentId_idx" ON "MissionAssignment"("agentId");

-- CreateIndex
CREATE INDEX "MissionStatusHistory_missionId_changedAt_idx" ON "MissionStatusHistory"("missionId", "changedAt");

-- CreateIndex
CREATE INDEX "Tour_agencyId_plannedDate_idx" ON "Tour"("agencyId", "plannedDate");

-- CreateIndex
CREATE INDEX "Tour_assignedAgentId_plannedDate_idx" ON "Tour"("assignedAgentId", "plannedDate");

-- CreateIndex
CREATE UNIQUE INDEX "TourStop_tourId_sequence_key" ON "TourStop"("tourId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "TourStop_tourId_missionId_key" ON "TourStop"("tourId", "missionId");

-- CreateIndex
CREATE INDEX "Visit_missionId_idx" ON "Visit"("missionId");

-- CreateIndex
CREATE INDEX "Visit_agentId_checkInAtDevice_idx" ON "Visit"("agentId", "checkInAtDevice");

-- CreateIndex
CREATE INDEX "Report_missionId_idx" ON "Report"("missionId");

-- CreateIndex
CREATE INDEX "Report_authorId_status_idx" ON "Report"("authorId", "status");

-- CreateIndex
CREATE INDEX "Report_submittedAtServer_idx" ON "Report"("submittedAtServer");

-- CreateIndex
CREATE UNIQUE INDEX "ReportVersion_reportId_versionNumber_key" ON "ReportVersion"("reportId", "versionNumber");

-- CreateIndex
CREATE INDEX "ReportAddendum_reportId_createdAt_idx" ON "ReportAddendum"("reportId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Evidence_storageKey_key" ON "Evidence"("storageKey");

-- CreateIndex
CREATE INDEX "Evidence_reportId_idx" ON "Evidence"("reportId");

-- CreateIndex
CREATE INDEX "Evidence_visitId_idx" ON "Evidence"("visitId");

-- CreateIndex
CREATE INDEX "CounterVerification_originalReportId_idx" ON "CounterVerification"("originalReportId");

-- CreateIndex
CREATE INDEX "CounterVerification_supervisorId_idx" ON "CounterVerification"("supervisorId");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationDiscrepancy_counterVerificationId_fieldCode_key" ON "VerificationDiscrepancy"("counterVerificationId", "fieldCode");

-- CreateIndex
CREATE UNIQUE INDEX "FollowUpAction_reference_key" ON "FollowUpAction"("reference");

-- CreateIndex
CREATE INDEX "FollowUpAction_assignedToId_dueAt_idx" ON "FollowUpAction"("assignedToId", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUpAction_agencyId_status_dueAt_idx" ON "FollowUpAction"("agencyId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUpActionEvent_actionId_changedAt_idx" ON "FollowUpActionEvent"("actionId", "changedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentPromise_reference_key" ON "PaymentPromise"("reference");

-- CreateIndex
CREATE INDEX "PaymentPromise_agencyId_promisedDate_idx" ON "PaymentPromise"("agencyId", "promisedDate");

-- CreateIndex
CREATE INDEX "PaymentPromise_debtorClientId_idx" ON "PaymentPromise"("debtorClientId");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_sequence_key" ON "AuditEvent"("sequence");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_eventHash_key" ON "AuditEvent"("eventHash");

-- CreateIndex
CREATE INDEX "AuditEvent_entityType_entityId_idx" ON "AuditEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditEvent_actorId_createdAt_idx" ON "AuditEvent"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_agencyId_createdAt_idx" ON "AuditEvent"("agencyId", "createdAt");

-- CreateIndex
CREATE INDEX "ImportBatch_sourceSystem_snapshotDate_idx" ON "ImportBatch"("sourceSystem", "snapshotDate");

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_sourceSystem_entityType_checksum_key" ON "ImportBatch"("sourceSystem", "entityType", "checksum");

-- CreateIndex
CREATE INDEX "ImportReject_importBatchId_idx" ON "ImportReject"("importBatchId");

-- CreateIndex
CREATE UNIQUE INDEX "KpiDefinition_code_key" ON "KpiDefinition"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ThresholdSetting_code_key" ON "ThresholdSetting"("code");

-- CreateIndex
CREATE INDEX "Notification_recipientId_readAt_idx" ON "Notification"("recipientId", "readAt");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_userId_key_key" ON "IdempotencyRecord"("userId", "key");

-- AddForeignKey
ALTER TABLE "Agency" ADD CONSTRAINT "Agency_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Zone" ADD CONSTRAINT "Zone_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAgencyScope" ADD CONSTRAINT "UserAgencyScope_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAgencyScope" ADD CONSTRAINT "UserAgencyScope_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceRegistration" ADD CONSTRAINT "DeviceRegistration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientReference" ADD CONSTRAINT "ClientReference_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientReference" ADD CONSTRAINT "ClientReference_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prospect" ADD CONSTRAINT "Prospect_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prospect" ADD CONSTRAINT "Prospect_convertedClientId_fkey" FOREIGN KEY ("convertedClientId") REFERENCES "ClientReference"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCrossReference" ADD CONSTRAINT "ClientCrossReference_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ClientReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanReference" ADD CONSTRAINT "LoanReference_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ClientReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanReference" ADD CONSTRAINT "LoanReference_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanReference" ADD CONSTRAINT "LoanReference_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtorSnapshot" ADD CONSTRAINT "DebtorSnapshot_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ClientReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtorSnapshot" ADD CONSTRAINT "DebtorSnapshot_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "LoanReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtorSnapshot" ADD CONSTRAINT "DebtorSnapshot_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtorSnapshot" ADD CONSTRAINT "DebtorSnapshot_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuaranteeReference" ADD CONSTRAINT "GuaranteeReference_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "LoanReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuaranteeReference" ADD CONSTRAINT "GuaranteeReference_ownerClientId_fkey" FOREIGN KEY ("ownerClientId") REFERENCES "ClientReference"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuaranteeReference" ADD CONSTRAINT "GuaranteeReference_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuarantorReference" ADD CONSTRAINT "GuarantorReference_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "LoanReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuarantorReference" ADD CONSTRAINT "GuarantorReference_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationHistory" ADD CONSTRAINT "LocationHistory_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionType" ADD CONSTRAINT "MissionType_formTemplateId_fkey" FOREIGN KEY ("formTemplateId") REFERENCES "FormTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_missionTypeId_fkey" FOREIGN KEY ("missionTypeId") REFERENCES "MissionType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "Zone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_parentMissionId_fkey" FOREIGN KEY ("parentMissionId") REFERENCES "Mission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionAssignment" ADD CONSTRAINT "MissionAssignment_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionStatusHistory" ADD CONSTRAINT "MissionStatusHistory_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tour" ADD CONSTRAINT "Tour_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourStop" ADD CONSTRAINT "TourStop_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourStop" ADD CONSTRAINT "TourStop_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_formTemplateId_fkey" FOREIGN KEY ("formTemplateId") REFERENCES "FormTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportVersion" ADD CONSTRAINT "ReportVersion_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportAddendum" ADD CONSTRAINT "ReportAddendum_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evidence" ADD CONSTRAINT "Evidence_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evidence" ADD CONSTRAINT "Evidence_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CounterVerification" ADD CONSTRAINT "CounterVerification_originalMissionId_fkey" FOREIGN KEY ("originalMissionId") REFERENCES "Mission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CounterVerification" ADD CONSTRAINT "CounterVerification_originalReportId_fkey" FOREIGN KEY ("originalReportId") REFERENCES "Report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CounterVerification" ADD CONSTRAINT "CounterVerification_verificationMissionId_fkey" FOREIGN KEY ("verificationMissionId") REFERENCES "Mission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationDiscrepancy" ADD CONSTRAINT "VerificationDiscrepancy_counterVerificationId_fkey" FOREIGN KEY ("counterVerificationId") REFERENCES "CounterVerification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationDiscrepancy" ADD CONSTRAINT "VerificationDiscrepancy_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "FollowUpAction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpAction" ADD CONSTRAINT "FollowUpAction_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpAction" ADD CONSTRAINT "FollowUpAction_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ClientReference"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpAction" ADD CONSTRAINT "FollowUpAction_completionEvidenceId_fkey" FOREIGN KEY ("completionEvidenceId") REFERENCES "Evidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpActionEvent" ADD CONSTRAINT "FollowUpActionEvent_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "FollowUpAction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentPromise" ADD CONSTRAINT "PaymentPromise_debtorClientId_fkey" FOREIGN KEY ("debtorClientId") REFERENCES "ClientReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentPromise" ADD CONSTRAINT "PaymentPromise_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "LoanReference"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentPromise" ADD CONSTRAINT "PaymentPromise_sourceMissionId_fkey" FOREIGN KEY ("sourceMissionId") REFERENCES "Mission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportReject" ADD CONSTRAINT "ImportReject_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
