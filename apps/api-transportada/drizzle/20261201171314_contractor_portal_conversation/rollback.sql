-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Tira a autorização de conversa e ocorrência pelo portal (spec 348 T4b). As chaves ligadas se perdem:
-- depois do rollback a API anterior volta a deixar toda contratante conversar e decidir.
BEGIN;

SET LOCAL lock_timeout = '3s';

ALTER TABLE "contractor_portal_bindings" DROP COLUMN "conversation_enabled";
ALTER TABLE "contractors" DROP COLUMN "portal_conversation_enabled";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261201171314_contractor_portal_conversation';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one contractor_portal_conversation journal entry, removed %',
      deleted_migrations;
  END IF;
END
$$;

COMMIT;
