ALTER TABLE "ClientReference" ADD COLUMN "collectorCode" TEXT, ADD COLUMN "collectorName" TEXT;
CREATE INDEX "ClientReference_agencyId_collectorCode_idx" ON "ClientReference" ("agencyId","collectorCode");
CREATE TABLE "SupervisionStop" ("missionId" UUID NOT NULL REFERENCES "Mission"(id), "clientId" UUID NOT NULL REFERENCES "ClientReference"(id), "collectorCode" TEXT NOT NULL, "collectorName" TEXT NOT NULL, outcome TEXT CHECK (outcome IN ('CHECKED','ABSENT')), "visitedAt" TIMESTAMPTZ(3), PRIMARY KEY ("missionId","clientId"));
