CREATE TABLE "contractor_address_change_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL,
	"nfe_document_id" uuid NOT NULL,
	"requested_by_membership_id" uuid NOT NULL,
	"postal_code" text NOT NULL,
	"street" text NOT NULL,
	"number" text NOT NULL,
	"complement" text,
	"district" text,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"city_code" text,
	"reason" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by_membership_id" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"delivery_address_override_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contractor_address_change_requests_status_check" CHECK ("status" in ('pending', 'confirmed', 'refused')),
	CONSTRAINT "contractor_address_change_requests_postal_code_check" CHECK ("postal_code" ~ '^[0-9]{8}$'),
	CONSTRAINT "contractor_address_change_requests_state_check" CHECK ("state" ~ '^[A-Z]{2}$'),
	CONSTRAINT "contractor_address_change_requests_city_code_check" CHECK ("city_code" is null or "city_code" ~ '^[0-9]{7}$'),
	CONSTRAINT "contractor_address_change_requests_text_check" CHECK (length("street") > 0 and length("number") > 0 and length("city") > 0),
	CONSTRAINT "contractor_address_change_requests_decision_check" CHECK (("status" = 'pending') = ("decided_at" is null and "decided_by_membership_id" is null)),
	CONSTRAINT "contractor_address_change_requests_override_check" CHECK ("delivery_address_override_id" is null or "status" = 'confirmed')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "contractor_address_change_requests_one_pending_idx" ON "contractor_address_change_requests" ("company_id","nfe_document_id") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "contractor_address_change_requests_company_status_idx" ON "contractor_address_change_requests" ("company_id","status","created_at");--> statement-breakpoint
ALTER TABLE "contractor_address_change_requests" ADD CONSTRAINT "contractor_address_change_requests_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "contractor_address_change_requests" ADD CONSTRAINT "contractor_address_change_requests_company_document_fk" FOREIGN KEY ("company_id","nfe_document_id") REFERENCES "nfe_documents"("company_id","id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "contractor_address_change_requests" ADD CONSTRAINT "contractor_address_change_requests_requester_membership_fk" FOREIGN KEY ("requested_by_membership_id","company_id") REFERENCES "user_company_memberships"("id","company_id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "contractor_address_change_requests" ADD CONSTRAINT "contractor_address_change_requests_decider_membership_fk" FOREIGN KEY ("decided_by_membership_id","company_id") REFERENCES "user_company_memberships"("id","company_id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "contractor_address_change_requests" ADD CONSTRAINT "contractor_address_change_requests_override_fk" FOREIGN KEY ("delivery_address_override_id") REFERENCES "delivery_address_overrides"("id") ON DELETE SET NULL ON UPDATE CASCADE;