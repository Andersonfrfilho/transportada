-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Remove o estado da queda do WhatsApp por empresa (spec 346). Perde-se só o controle de "já avisei esta queda":
-- na próxima queda o aviso sai de novo normalmente.
BEGIN;

SET LOCAL lock_timeout = '3s';

DROP TABLE "whatsapp_outage_states";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261130221811_whatsapp_outage_states';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one whatsapp_outage_states journal entry, removed %',
      deleted_migrations;
  END IF;
END
$$;

COMMIT;
