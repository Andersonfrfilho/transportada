-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Spec 355 T1: remove a tabela do grupo do escritorio e as colunas de canal de grupo do pedido da 144.
--
-- ⚠️ Só com aprovação humana, e só depois de desligar o despachante do grupo. Recusa-se a rodar com grupo cadastrado
-- ou com pedido de grupo gravado (channel <> 'meta_direct'): o historico se perderia.
BEGIN;

SET LOCAL lock_timeout = '3s';

DO $$
DECLARE
  groups integer;
  group_requests integer;
BEGIN
  SELECT count(*) INTO groups FROM "office_whatsapp_groups";
  IF groups > 0 THEN
    RAISE EXCEPTION 'office_whatsapp_groups has % rows; refusing to drop', groups;
  END IF;
  SELECT count(*) INTO group_requests FROM "whatsapp_command_requests" WHERE "channel" <> 'meta_direct';
  IF group_requests > 0 THEN
    RAISE EXCEPTION 'whatsapp_command_requests has % group-channel rows; refusing to drop columns', group_requests;
  END IF;
END
$$;

DROP INDEX "whatsapp_command_requests_open_short_code_idx";

ALTER TABLE "whatsapp_command_requests"
  DROP COLUMN "channel",
  DROP COLUMN "group_jid",
  DROP COLUMN "requester_phone",
  DROP COLUMN "short_code",
  DROP COLUMN "billing_offer_status",
  DROP COLUMN "billing_offer_expires_at";

DROP TABLE "office_whatsapp_groups";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261211191146_office_whatsapp_groups';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one office_whatsapp_groups journal entry, removed %',
      deleted_migrations;
  END IF;
END
$$;

COMMIT;
