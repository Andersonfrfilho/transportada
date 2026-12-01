-- Copyright (c) 2026 Ada Technology. MIT License.
-- Spec 349 T1: o envio do XML da NF-e ao cliente de entrega. Aditiva: a marca "precisa do XML" no cadastro do cliente
-- (`needs_nfe_xml`, padrão false) e o override por parada (`nfe_xml_required`, nulo = segue o cadastro), o tipo de
-- contato `nfe_xml`, os e-mails do override (`trip_stop_nfe_xml_recipients`), o registro dos envios
-- (`nfe_xml_deliveries`) e o fio de e-mail sem contratante (`nfe_xml_delivery`). Nenhuma linha existente muda.
CREATE TABLE "nfe_xml_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"nfe_document_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"trip_document_id" uuid NOT NULL,
	"stop_id" uuid,
	"requester_kind" varchar(16) NOT NULL,
	"requested_by_user_id" uuid,
	"channel" varchar(16) NOT NULL,
	"address" text,
	"address_source" varchar(16),
	"contact_id" uuid,
	"status" varchar(16) NOT NULL,
	"reason" varchar(40),
	"delivery_key" varchar(200) NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"mail_message_id" uuid,
	"xml_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "nfe_xml_deliveries_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "nfe_xml_deliveries_company_delivery_key_unique" UNIQUE("company_id","delivery_key"),
	CONSTRAINT "nfe_xml_deliveries_requester_kind_check" CHECK ("requester_kind" in ('driver', 'office', 'automation')),
	CONSTRAINT "nfe_xml_deliveries_channel_check" CHECK ("channel" in ('app', 'whatsapp', 'panel', 'auto')),
	CONSTRAINT "nfe_xml_deliveries_requester_channel_check" CHECK (("requester_kind" = 'driver' and "channel" in ('app', 'whatsapp') and "requested_by_user_id" is not null) or ("requester_kind" = 'office' and "channel" = 'panel' and "requested_by_user_id" is not null) or ("requester_kind" = 'automation' and "channel" = 'auto' and "requested_by_user_id" is null)),
	CONSTRAINT "nfe_xml_deliveries_status_check" CHECK ("status" in ('queued', 'sent', 'failed', 'skipped')),
	CONSTRAINT "nfe_xml_deliveries_reason_check" CHECK ("reason" is null or "reason" in ('no_recipient', 'xml_unavailable', 'attachment_too_large', 'mail_not_ready', 'recipient_not_allowed', 'document_not_authorized', 'send_failed', 'bounced')),
	CONSTRAINT "nfe_xml_deliveries_reason_status_check" CHECK (("status" in ('failed', 'skipped')) = ("reason" is not null)),
	CONSTRAINT "nfe_xml_deliveries_address_source_check" CHECK ("address_source" is null or "address_source" in ('stop', 'client', 'nfe', 'informed')),
	CONSTRAINT "nfe_xml_deliveries_address_check" CHECK (("address" is null and "address_source" is null and "status" = 'skipped') or ("address" is not null and "address_source" is not null and length("address") <= 254 and "address" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
	CONSTRAINT "nfe_xml_deliveries_delivery_key_check" CHECK (char_length("delivery_key") between 1 and 200),
	CONSTRAINT "nfe_xml_deliveries_attempt_check" CHECK ("attempt" >= 0),
	CONSTRAINT "nfe_xml_deliveries_xml_sha256_check" CHECK ("xml_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "nfe_xml_deliveries_sent_at_check" CHECK (("status" = 'sent') = ("sent_at" is not null)),
	CONSTRAINT "nfe_xml_deliveries_mail_message_check" CHECK ("mail_message_id" is null or "status" <> 'skipped')
);
--> statement-breakpoint
CREATE TABLE "trip_stop_nfe_xml_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL,
	"stop_id" uuid NOT NULL,
	"contact_id" uuid,
	"address" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_stop_nfe_xml_recipients_target_check" CHECK (("contact_id" is null) <> ("address" is null)),
	CONSTRAINT "trip_stop_nfe_xml_recipients_address_check" CHECK ("address" is null or (length("address") <= 254 and "address" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
);
--> statement-breakpoint
ALTER TABLE "delivery_clients" ADD COLUMN "needs_nfe_xml" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_stops" ADD COLUMN "nfe_xml_required" boolean;--> statement-breakpoint
CREATE UNIQUE INDEX "nfe_xml_deliveries_company_mail_message_unique" ON "nfe_xml_deliveries" ("company_id","mail_message_id") WHERE "mail_message_id" is not null;--> statement-breakpoint
CREATE INDEX "nfe_xml_deliveries_company_document_created_idx" ON "nfe_xml_deliveries" ("company_id","nfe_document_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "nfe_xml_deliveries_company_trip_idx" ON "nfe_xml_deliveries" ("company_id","trip_id");--> statement-breakpoint
CREATE INDEX "nfe_xml_deliveries_company_request_idx" ON "nfe_xml_deliveries" ("company_id","request_id");--> statement-breakpoint
CREATE INDEX "trip_stop_nfe_xml_recipients_stop_idx" ON "trip_stop_nfe_xml_recipients" ("company_id","stop_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trip_stop_nfe_xml_recipients_stop_contact_unique" ON "trip_stop_nfe_xml_recipients" ("company_id","stop_id","contact_id") WHERE "contact_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "trip_stop_nfe_xml_recipients_stop_address_unique" ON "trip_stop_nfe_xml_recipients" ("company_id","stop_id",lower("address")) WHERE "address" is not null;--> statement-breakpoint
ALTER TABLE "nfe_xml_deliveries" ADD CONSTRAINT "nfe_xml_deliveries_company_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "nfe_xml_deliveries" ADD CONSTRAINT "nfe_xml_deliveries_document_fk" FOREIGN KEY ("company_id","nfe_document_id") REFERENCES "nfe_documents"("company_id","id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "nfe_xml_deliveries" ADD CONSTRAINT "nfe_xml_deliveries_trip_fk" FOREIGN KEY ("company_id","trip_id") REFERENCES "trips"("company_id","id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "nfe_xml_deliveries" ADD CONSTRAINT "nfe_xml_deliveries_trip_document_fk" FOREIGN KEY ("company_id","trip_document_id") REFERENCES "trip_documents"("company_id","id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "nfe_xml_deliveries" ADD CONSTRAINT "nfe_xml_deliveries_requested_by_user_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "identity_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "nfe_xml_deliveries" ADD CONSTRAINT "nfe_xml_deliveries_mail_message_fk" FOREIGN KEY ("company_id","mail_message_id") REFERENCES "contractor_mail_messages"("company_id","id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "trip_stop_nfe_xml_recipients" ADD CONSTRAINT "trip_stop_nfe_xml_recipients_company_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "trip_stop_nfe_xml_recipients" ADD CONSTRAINT "trip_stop_nfe_xml_recipients_stop_fk" FOREIGN KEY ("company_id","stop_id") REFERENCES "trip_stops"("company_id","id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "delivery_client_contacts" DROP CONSTRAINT "delivery_client_contacts_purpose_check", ADD CONSTRAINT "delivery_client_contacts_purpose_check" CHECK ("purpose" in ('boleto', 'invoice', 'finance', 'general', 'nfe_xml'));--> statement-breakpoint
ALTER TABLE "contractor_mail_threads" DROP CONSTRAINT "contractor_mail_threads_subject_type_check", ADD CONSTRAINT "contractor_mail_threads_subject_type_check" CHECK ("subject_type" in ('stop_occurrence', 'document_occurrence', 'delivery_charge', 'setup_test', 'address_correction', 'client_document_occurrence', 'client_stop_occurrence', 'nfe_xml_delivery'));--> statement-breakpoint
ALTER TABLE "contractor_mail_threads" DROP CONSTRAINT "contractor_mail_threads_contractor_setup_test_check", ADD CONSTRAINT "contractor_mail_threads_contractor_setup_test_check" CHECK (("subject_type" in ('setup_test', 'nfe_xml_delivery')) = ("contractor_id" is null));