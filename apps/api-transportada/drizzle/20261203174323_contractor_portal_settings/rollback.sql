-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Spec 354 T3.1: remove a configuração "Portal do contratante" por empresa.
--
-- ⚠️ Só com aprovação humana. Sem a linha, o portal volta ao padrão (assistente, recomendações e cidades de
-- cobertura desligados, 30 dias de inativo): nenhum dado de negócio se perde, só a escolha da equipe.
BEGIN;

SET LOCAL lock_timeout = '3s';

DROP TABLE "company_contractor_portal_settings";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261203174323_contractor_portal_settings';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one contractor_portal_settings journal entry, removed %', deleted_migrations;
  END IF;
END
$$;

COMMIT;
