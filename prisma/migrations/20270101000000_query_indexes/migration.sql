-- Trigram indexes accelerate the case-insensitive substring searches used by
-- GET /api/notes?q=... . The operator class matches PostgreSQL LIKE/ILIKE.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "notes_title_trgm_idx" ON "notes" USING GIN ("title" gin_trgm_ops);
CREATE INDEX "notes_content_trgm_idx" ON "notes" USING GIN ("content" gin_trgm_ops);

-- Match the list endpoint's tenant filter and stable chronological ordering.
CREATE INDEX "notes_user_id_created_at_id_idx" ON "notes"("user_id", "created_at", "id");
CREATE INDEX "notes_user_id_updated_at_id_idx" ON "notes"("user_id", "updated_at", "id");
CREATE INDEX "note_links_user_id_source_note_id_idx" ON "note_links"("user_id", "source_note_id");
