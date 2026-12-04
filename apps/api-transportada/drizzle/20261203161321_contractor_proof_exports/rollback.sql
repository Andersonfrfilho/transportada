-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Spec 354 T1.4: remove os pedidos de PDF de comprovantes do portal e o outbox deles.
--
-- ⚠️ Só com aprovação humana. Recusa-se a rodar com pedido em andamento (pending/generating): o cliente estaria
-- esperando um arquivo que nunca chegaria. Arquivos prontos ficam no bucket até expirar por conta própria.
BEGIN;

SET LOCAL lock_timeout = '3s';

DO $$
DECLARE
  in_flight integer;
BEGIN
  SELECT count(*) INTO in_flight
  FROM "contractor_proof_exports"
  WHERE "status" IN ('pending', 'generating');
  IF in_flight > 0 THEN
    RAISE EXCEPTION 'contractor proof exports in flight (% rows); refusing to drop the spec 354 tables', in_flight;
  END IF;
END
$$;

DROP TABLE "contractor_proof_export_outbox";
DROP TABLE "contractor_proof_exports";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261203161321_contractor_proof_exports';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one contractor_proof_exports journal entry, removed %', deleted_migrations;
  END IF;
END
$$;

COMMIT;
