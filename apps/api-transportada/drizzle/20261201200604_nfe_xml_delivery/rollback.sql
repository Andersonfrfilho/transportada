-- Copyright (c) 2026 Ada Technology. MIT License.
-- Manual rollback only. Do not run from application startup.
-- Desfaz a spec 349 T1. RECUSA reverter enquanto existir qualquer dado gravado pela feature: envio registrado, e-mail
-- de override de parada, parada com override, cliente marcado, contato `nfe_xml` ou fio `nfe_xml_delivery`. Confira antes
-- (as contagens estão nas mensagens de erro abaixo) e decida o que fazer com cada linha; este script não apaga dado.
BEGIN;

SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "nfe_xml_deliveries") THEN
    RAISE EXCEPTION 'nfe_xml_deliveries has recorded deliveries; resolve them before rolling back';
  END IF;
  IF EXISTS (SELECT 1 FROM "trip_stop_nfe_xml_recipients") THEN
    RAISE EXCEPTION 'trip_stop_nfe_xml_recipients has stop recipients; resolve them before rolling back';
  END IF;
  IF EXISTS (SELECT 1 FROM "trip_stops" WHERE "nfe_xml_required" IS NOT NULL) THEN
    RAISE EXCEPTION 'trip_stops has nfe_xml_required overrides; resolve them before rolling back';
  END IF;
  IF EXISTS (SELECT 1 FROM "delivery_clients" WHERE "needs_nfe_xml") THEN
    RAISE EXCEPTION 'delivery_clients has needs_nfe_xml marks; resolve them before rolling back';
  END IF;
  IF EXISTS (SELECT 1 FROM "delivery_client_contacts" WHERE "purpose" = 'nfe_xml') THEN
    RAISE EXCEPTION 'delivery_client_contacts has nfe_xml contacts; resolve them before rolling back';
  END IF;
  IF EXISTS (SELECT 1 FROM "contractor_mail_threads" WHERE "subject_type" = 'nfe_xml_delivery') THEN
    RAISE EXCEPTION 'contractor_mail_threads has nfe_xml_delivery threads; resolve them before rolling back';
  END IF;
END
$$;

ALTER TABLE "contractor_mail_threads"
  DROP CONSTRAINT "contractor_mail_threads_contractor_setup_test_check",
  ADD CONSTRAINT "contractor_mail_threads_contractor_setup_test_check" CHECK (("subject_type" = 'setup_test') = ("contractor_id" is null));
ALTER TABLE "contractor_mail_threads"
  DROP CONSTRAINT "contractor_mail_threads_subject_type_check",
  ADD CONSTRAINT "contractor_mail_threads_subject_type_check" CHECK ("subject_type" in ('stop_occurrence', 'document_occurrence', 'delivery_charge', 'setup_test', 'address_correction', 'client_document_occurrence', 'client_stop_occurrence'));
ALTER TABLE "delivery_client_contacts"
  DROP CONSTRAINT "delivery_client_contacts_purpose_check",
  ADD CONSTRAINT "delivery_client_contacts_purpose_check" CHECK ("purpose" in ('boleto', 'invoice', 'finance', 'general'));

DROP TABLE "nfe_xml_deliveries";
DROP TABLE "trip_stop_nfe_xml_recipients";
ALTER TABLE "trip_stops" DROP COLUMN "nfe_xml_required";
ALTER TABLE "delivery_clients" DROP COLUMN "needs_nfe_xml";

DO $$
DECLARE
  deleted_migrations integer;
BEGIN
  DELETE FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261201200604_nfe_xml_delivery';

  GET DIAGNOSTICS deleted_migrations = ROW_COUNT;
  IF deleted_migrations <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one nfe_xml_delivery journal entry, removed %',
      deleted_migrations;
  END IF;
END
$$;

COMMIT;
