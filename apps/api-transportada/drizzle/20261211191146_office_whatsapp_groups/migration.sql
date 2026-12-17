-- Spec 355 T1: grupo de WhatsApp do escritorio (office_whatsapp_groups) e colunas de canal de grupo, codigo curto e oferta de fatura em whatsapp_command_requests. Aditiva: tabela nova e colunas anulaveis (channel tem padrao 'meta_direct'), sem backfill; o pedido da 144 segue valido.
CREATE TABLE "office_whatsapp_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL,
	"group_jid" text NOT NULL,
	"group_name" text DEFAULT '' NOT NULL,
	"responsible_user_id" uuid NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "office_whatsapp_groups_company_group_unique" UNIQUE("company_id","group_jid"),
	CONSTRAINT "office_whatsapp_groups_group_jid_check" CHECK ("group_jid" ~ '^[0-9]+(-[0-9]+)?@g\.us$')
);
--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD COLUMN "channel" text DEFAULT 'meta_direct' NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD COLUMN "group_jid" text;--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD COLUMN "requester_phone" text;--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD COLUMN "short_code" text;--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD COLUMN "billing_offer_status" text;--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD COLUMN "billing_offer_expires_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_command_requests_open_short_code_idx" ON "whatsapp_command_requests" ("company_id","short_code") WHERE "short_code" is not null and ("status" in ('previewed', 'confirming', 'dispatched') or "billing_offer_status" = 'offered');--> statement-breakpoint
ALTER TABLE "office_whatsapp_groups" ADD CONSTRAINT "office_whatsapp_groups_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "office_whatsapp_groups" ADD CONSTRAINT "office_whatsapp_groups_responsible_membership_fk" FOREIGN KEY ("responsible_user_id","company_id") REFERENCES "user_company_memberships"("user_id","company_id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "office_whatsapp_groups" ADD CONSTRAINT "office_whatsapp_groups_created_by_membership_fk" FOREIGN KEY ("created_by_user_id","company_id") REFERENCES "user_company_memberships"("user_id","company_id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD CONSTRAINT "whatsapp_command_requests_channel_check" CHECK ("channel" in ('meta_direct', 'evolution_group'));--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD CONSTRAINT "whatsapp_command_requests_group_jid_check" CHECK ("group_jid" is null or "group_jid" ~ '^[0-9]+(-[0-9]+)?@g\.us$');--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD CONSTRAINT "whatsapp_command_requests_requester_phone_check" CHECK ("requester_phone" is null or "requester_phone" ~ '^[0-9]{10,15}$');--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD CONSTRAINT "whatsapp_command_requests_short_code_check" CHECK ("short_code" is null or char_length("short_code") = 4);--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD CONSTRAINT "whatsapp_command_requests_billing_offer_status_check" CHECK ("billing_offer_status" is null or "billing_offer_status" in ('offered', 'accepted', 'expired', 'declined'));--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD CONSTRAINT "whatsapp_command_requests_billing_offer_expiry_check" CHECK ("billing_offer_status" is distinct from 'offered' or "billing_offer_expires_at" is not null);--> statement-breakpoint
ALTER TABLE "whatsapp_command_requests" ADD CONSTRAINT "whatsapp_command_requests_group_channel_check" CHECK ("channel" <> 'evolution_group' or ("group_jid" is not null and "requester_phone" is not null));