-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Volta o recorte "all" (sem documentos) às CHECK do pedido de PDF de comprovantes do portal (spec 354 T5.2 B1).
-- Nenhuma linha "all" existe (a API só grava "bound"), então devolver a regra antiga não perde dado.
BEGIN;

SET LOCAL lock_timeout = '3s';

ALTER TABLE "contractor_proof_exports"
  DROP CONSTRAINT "contractor_proof_exports_scope_kind_check",
  ADD CONSTRAINT "contractor_proof_exports_scope_kind_check" CHECK ("scope_kind" in ('all', 'bound'));
ALTER TABLE "contractor_proof_exports"
  DROP CONSTRAINT "contractor_proof_exports_scope_check",
  ADD CONSTRAINT "contractor_proof_exports_scope_check" CHECK (("scope_kind" = 'all') = (cardinality("scope_tax_ids") = 0));

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261204000109_contractor_proof_export_scope_bound_only';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one contractor_proof_export_scope_bound_only journal entry, removed %',
      deleted_migrations;
  END IF;
END
$$;

COMMIT;
