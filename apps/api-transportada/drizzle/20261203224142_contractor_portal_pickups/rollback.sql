-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Tira a chave "Mostrar Coletas no portal" (spec 354 RF-B6). As escolhas por contratante se perdem: depois do rollback
-- a API anterior volta a mostrar a aba Coletas para toda contratante.
BEGIN;

SET LOCAL lock_timeout = '3s';

ALTER TABLE "contractors" DROP COLUMN "show_pickups_in_portal";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261203224142_contractor_portal_pickups';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one contractor_portal_pickups journal entry, removed %',
      deleted_migrations;
  END IF;
END
$$;

COMMIT;
