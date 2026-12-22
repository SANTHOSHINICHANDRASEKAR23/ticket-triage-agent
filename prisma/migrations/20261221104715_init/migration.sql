-- CreateEnum
CREATE TYPE "TicketCategory" AS ENUM ('Payment', 'Technical', 'Delivery', 'Account', 'Other');

-- CreateEnum
CREATE TYPE "TicketPriority" AS ENUM ('Low', 'Medium', 'High', 'Critical');

-- CreateEnum
CREATE TYPE "TicketSentiment" AS ENUM ('Positive', 'Neutral', 'Negative');

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "ticketText" VARCHAR(5000) NOT NULL,
    "category" "TicketCategory" NOT NULL,
    "priority" "TicketPriority" NOT NULL,
    "sentiment" "TicketSentiment" NOT NULL,
    "summary" TEXT NOT NULL,
    "suggestedResponse" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Ticket_createdAt_idx" ON "Ticket"("createdAt");

-- CreateIndex
CREATE INDEX "Ticket_category_priority_idx" ON "Ticket"("category", "priority");

-- CreateIndex
CREATE INDEX "Ticket_sentiment_idx" ON "Ticket"("sentiment");
