-- Add confidence and classification explanation fields.
-- Defaults preserve existing ticket records.

ALTER TABLE "Ticket"
ADD COLUMN "classificationReason" TEXT NOT NULL
DEFAULT 'Not available for historical tickets',
ADD COLUMN "confidenceScore" INTEGER NOT NULL
DEFAULT 0;