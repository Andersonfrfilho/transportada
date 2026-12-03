-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Spec 354 T4.3: remove a fila de perguntas do assistente do portal.
--
-- ⚠️ Só com aprovação humana. Apaga as perguntas que o assistente não soube responder e as respostas da equipe; nenhum
-- dado de negócio fora desta tabela se perde. O portal precisa estar com o assistente desligado antes.
BEGIN;

SET LOCAL lock_timeout = '3s';

DROP TABLE "contractor_assistant_questions";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261203202840_contractor_assistant_questions';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one contractor_assistant_questions journal entry, removed %', deleted_migrations;
  END IF;
END
$$;

COMMIT;
