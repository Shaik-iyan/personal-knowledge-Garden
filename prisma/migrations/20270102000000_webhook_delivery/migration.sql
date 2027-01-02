ALTER TABLE "webhooks"
ADD COLUMN "event_types" TEXT[] NOT NULL DEFAULT ARRAY['*']::TEXT[];

ALTER TABLE "webhook_events"
ADD COLUMN "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "locked_at" TIMESTAMP(3),
ADD COLUMN "delivered_at" TIMESTAMP(3),
ADD COLUMN "last_error" TEXT;

CREATE INDEX "webhook_events_status_next_attempt_at_idx"
ON "webhook_events"("status", "next_attempt_at");
