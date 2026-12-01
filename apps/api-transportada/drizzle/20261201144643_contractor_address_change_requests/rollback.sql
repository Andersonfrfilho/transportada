-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Remove os pedidos de alteração de endereço feitos pelo portal (spec 348 T4c). Perde-se a trilha dos
-- pedidos (quem pediu, quem decidiu); os desvios de endereço já confirmados ficam em
-- delivery_address_overrides e continuam valendo.
BEGIN;

SET LOCAL lock_timeout = '3s';

DROP TABLE "contractor_address_change_requests";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261201144643_contractor_address_change_requests';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one contractor_address_change_requests journal entry, removed %',
      deleted_migrations;
  END IF;
END
$$;

COMMIT;
