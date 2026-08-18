CREATE INDEX "bot_versions_bot_id_created_at_idx" ON "bot_versions" USING btree ("bot_id","created_at" DESC);
