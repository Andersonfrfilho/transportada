CREATE TABLE "company_contractor_portal_settings" (
	"company_id" uuid PRIMARY KEY,
	"assistant_enabled" boolean DEFAULT false NOT NULL,
	"recommendations_enabled" boolean DEFAULT false NOT NULL,
	"coverage_cities_enabled" boolean DEFAULT false NOT NULL,
	"inactive_recipient_days" integer DEFAULT 30 NOT NULL,
	"updated_by_user_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_contractor_portal_settings_inactive_days_check" CHECK ("inactive_recipient_days" between 1 and 365)
);
--> statement-breakpoint
ALTER TABLE "company_contractor_portal_settings" ADD CONSTRAINT "company_contractor_portal_settings_company_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;