-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
--
-- Só tira a migration do diário. O provedor gravado fica como está: depois dela o operador pode ter trocado
-- uma empresa para o Sistema Nacional, e não há como separar essa escolha do valor que a migration gravou.
-- Para virar uma empresa, use a tela de configurações ou o `update` do runbook § 5.53.

BEGIN;

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261129001142_nfse_provider_existing_on_nota_rp';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one nfse_provider_existing_on_nota_rp journal entry, removed %',
      deleted_migrations;
  END IF;
END
$$;

COMMIT;
