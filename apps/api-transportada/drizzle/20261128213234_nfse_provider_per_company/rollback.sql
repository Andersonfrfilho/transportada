-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Tira o provedor da NFS-e por empresa (spec 345). Notas já emitidas no nacional continuam nacionais:
-- consulta e cancelamento seguem o provedor gravado na tentativa, não esta coluna.
BEGIN;

SET LOCAL lock_timeout = '3s';

ALTER TABLE "company_fiscal_profiles" DROP CONSTRAINT "company_fiscal_profiles_nfse_provider_check";
ALTER TABLE "company_fiscal_profiles" DROP COLUMN "nfse_provider";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261128213234_nfse_provider_per_company';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one nfse_provider_per_company journal entry, removed %',
      deleted_migrations;
  END IF;
END
$$;

COMMIT;
