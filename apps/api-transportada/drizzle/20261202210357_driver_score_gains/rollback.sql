-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Spec 352 T1.1: remove os quatro ganhos da nota do motorista de `company_delivery_proof_settings`.
--
-- ⚠️ Só com aprovação humana. Recusa-se a rodar quando alguma empresa trocou um valor (diferente do padrão 1): é escolha
-- do dono, e não volta sozinha.
BEGIN;

SET LOCAL lock_timeout = '3s';

DO $$
DECLARE
  customized integer;
BEGIN
  SELECT count(*) INTO customized
  FROM "company_delivery_proof_settings"
  WHERE "app_delivery_bonus_points" <> 1
    OR "ordered_flow_bonus_points" <> 1
    OR "punctual_photo_bonus_points" <> 1
    OR "whatsapp_punctual_photo_bonus_points" <> 1;
  IF customized > 0 THEN
    RAISE EXCEPTION 'driver score gains were customized (% rows); refusing to drop the spec 352 columns', customized;
  END IF;
END
$$;

ALTER TABLE "company_delivery_proof_settings"
  DROP CONSTRAINT "company_delivery_proof_settings_app_bonus_check",
  DROP CONSTRAINT "company_delivery_proof_settings_flow_bonus_check",
  DROP CONSTRAINT "company_delivery_proof_settings_photo_bonus_check",
  DROP CONSTRAINT "company_delivery_proof_settings_whatsapp_photo_bonus_check";
ALTER TABLE "company_delivery_proof_settings"
  DROP COLUMN "app_delivery_bonus_points",
  DROP COLUMN "ordered_flow_bonus_points",
  DROP COLUMN "punctual_photo_bonus_points",
  DROP COLUMN "whatsapp_punctual_photo_bonus_points";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261202210357_driver_score_gains';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one driver_score_gains journal entry, removed %', deleted_migrations;
  END IF;
END
$$;

COMMIT;
