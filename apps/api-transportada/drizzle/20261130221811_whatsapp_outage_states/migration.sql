CREATE TABLE "whatsapp_outage_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL CONSTRAINT "whatsapp_outage_states_company_id_unique" UNIQUE,
	"checks" jsonb DEFAULT '[]' NOT NULL,
	"cause" text,
	"outage_started_at" timestamp with time zone,
	"down_notified_at" timestamp with time zone,
	"unreachable_notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_outage_states_cause_check" CHECK ("cause" is null or "cause" in ('device_removed', 'unknown', 'unstable'))
);
--> statement-breakpoint
ALTER TABLE "whatsapp_outage_states" ADD CONSTRAINT "whatsapp_outage_states_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;