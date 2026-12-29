CREATE TYPE "WebhookStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED');

CREATE TABLE "users" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "password_hash" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "notes" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "tags" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "note_tags" (
  "note_id" UUID NOT NULL,
  "tag_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  CONSTRAINT "note_tags_pkey" PRIMARY KEY ("note_id", "tag_id")
);
CREATE TABLE "note_links" (
  "source_note_id" UUID NOT NULL,
  "target_note_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  CONSTRAINT "note_links_pkey" PRIMARY KEY ("source_note_id", "target_note_id"),
  CONSTRAINT "note_links_no_self" CHECK ("source_note_id" <> "target_note_id")
);
CREATE TABLE "revisions" (
  "id" UUID NOT NULL,
  "note_id" UUID NOT NULL,
  "content" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "revisions_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "webhooks" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "endpoint" TEXT NOT NULL,
  "secret" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhooks_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "webhook_events" (
  "id" UUID NOT NULL,
  "webhook_id" UUID NOT NULL,
  "event_type" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "WebhookStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "webhook_events_attempts_nonnegative" CHECK ("attempts" >= 0)
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "notes_id_user_id_key" ON "notes"("id", "user_id");
CREATE INDEX "notes_user_id_updated_at_idx" ON "notes"("user_id", "updated_at");
CREATE UNIQUE INDEX "tags_id_user_id_key" ON "tags"("id", "user_id");
CREATE UNIQUE INDEX "tags_user_id_name_key" ON "tags"("user_id", "name");
CREATE INDEX "note_tags_tag_id_user_id_idx" ON "note_tags"("tag_id", "user_id");
CREATE INDEX "note_links_target_note_id_user_id_idx" ON "note_links"("target_note_id", "user_id");
CREATE INDEX "revisions_note_id_created_at_idx" ON "revisions"("note_id", "created_at");
CREATE INDEX "webhooks_user_id_idx" ON "webhooks"("user_id");
CREATE INDEX "webhook_events_webhook_id_idx" ON "webhook_events"("webhook_id");
CREATE INDEX "webhook_events_status_created_at_idx" ON "webhook_events"("status", "created_at");
ALTER TABLE "notes" ADD CONSTRAINT "notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tags" ADD CONSTRAINT "tags_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_tags" ADD CONSTRAINT "note_tags_note_id_user_id_fkey" FOREIGN KEY ("note_id", "user_id") REFERENCES "notes"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_tags" ADD CONSTRAINT "note_tags_tag_id_user_id_fkey" FOREIGN KEY ("tag_id", "user_id") REFERENCES "tags"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_links" ADD CONSTRAINT "note_links_source_note_id_user_id_fkey" FOREIGN KEY ("source_note_id", "user_id") REFERENCES "notes"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_links" ADD CONSTRAINT "note_links_target_note_id_user_id_fkey" FOREIGN KEY ("target_note_id", "user_id") REFERENCES "notes"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "revisions" ADD CONSTRAINT "revisions_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_webhook_id_fkey" FOREIGN KEY ("webhook_id") REFERENCES "webhooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
