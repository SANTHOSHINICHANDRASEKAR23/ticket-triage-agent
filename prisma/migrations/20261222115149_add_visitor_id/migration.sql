-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "visitorId" VARCHAR(64);

-- CreateIndex
CREATE INDEX "Ticket_visitorId_createdAt_idx" ON "Ticket"("visitorId", "createdAt");
