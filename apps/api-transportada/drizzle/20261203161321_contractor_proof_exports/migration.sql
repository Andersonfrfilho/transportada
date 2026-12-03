CREATE TABLE "contractor_proof_export_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"event_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"export_id" uuid NOT NULL,
	"event_type" varchar(40) NOT NULL,
	"event_version" bigint DEFAULT 1 NOT NULL,
	"correlation_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"attempt" bigint DEFAULT 0 NOT NULL,
	"claim_owner" text,
	"claim_expires_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contractor_proof_export_outbox_company_event_id_unique" UNIQUE("company_id","event_id"),
	CONSTRAINT "contractor_proof_export_outbox_event_type_check" CHECK ("event_type" in ('requested')),
	CONSTRAINT "contractor_proof_export_outbox_attempt_check" CHECK ("attempt" >= 0),
	CONSTRAINT "contractor_proof_export_outbox_event_version_check" CHECK ("event_version" > 0),
	CONSTRAINT "contractor_proof_export_outbox_claim_check" CHECK (("claim_owner" is null) = ("claim_expires_at" is null)),
	CONSTRAINT "contractor_proof_export_outbox_payload_check" CHECK (jsonb_typeof("payload") = 'object')
);
--> statement-breakpoint
CREATE TABLE "contractor_proof_exports" (
	"id" uuid PRIMARY KEY,
	"company_id" uuid NOT NULL,
	"requested_by_user_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"scope_kind" varchar(16) NOT NULL,
	"scope_tax_ids" text[] NOT NULL,
	"scope_signature" varchar(64) NOT NULL,
	"filter" jsonb NOT NULL,
	"idempotency_key" varchar(64) NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"proof_count" integer NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"failure_code" varchar(64),
	"object_key" text,
	"size_bytes" bigint,
	"claim_owner" text,
	"claim_expires_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contractor_proof_exports_company_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "contractor_proof_exports_status_check" CHECK ("status" in ('expired', 'failed', 'generating', 'pending', 'ready')),
	CONSTRAINT "contractor_proof_exports_scope_kind_check" CHECK ("scope_kind" in ('all', 'bound')),
	CONSTRAINT "contractor_proof_exports_scope_check" CHECK (("scope_kind" = 'all') = (cardinality("scope_tax_ids") = 0)),
	CONSTRAINT "contractor_proof_exports_proof_count_check" CHECK ("proof_count" > 0),
	CONSTRAINT "contractor_proof_exports_attempt_check" CHECK ("attempt" >= 0 and "max_attempts" > 0 and "attempt" <= "max_attempts"),
	CONSTRAINT "contractor_proof_exports_ready_check" CHECK (("status" in ('ready', 'expired')) = ("ready_at" is not null and "expires_at" is not null)),
	CONSTRAINT "contractor_proof_exports_ready_object_check" CHECK ("status" <> 'ready' or ("object_key" is not null and "size_bytes" is not null)),
	CONSTRAINT "contractor_proof_exports_failure_check" CHECK (("status" = 'failed') = ("failure_code" is not null)),
	CONSTRAINT "contractor_proof_exports_claim_check" CHECK (("claim_owner" is null) = ("claim_expires_at" is null))
);
--> statement-breakpoint
CREATE INDEX "contractor_proof_export_outbox_due_idx" ON "contractor_proof_export_outbox" ("next_attempt_at","created_at") WHERE "published_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "contractor_proof_exports_active_idempotency_idx" ON "contractor_proof_exports" ("company_id","idempotency_key") WHERE "status" in ('pending', 'generating', 'ready');--> statement-breakpoint
CREATE INDEX "contractor_proof_exports_user_idx" ON "contractor_proof_exports" ("company_id","requested_by_user_id","created_at");--> statement-breakpoint
CREATE INDEX "contractor_proof_exports_company_status_idx" ON "contractor_proof_exports" ("company_id","status","created_at");--> statement-breakpoint
CREATE INDEX "contractor_proof_exports_recovery_idx" ON "contractor_proof_exports" ("status","claim_expires_at") WHERE "status" in ('pending', 'generating');--> statement-breakpoint
ALTER TABLE "contractor_proof_export_outbox" ADD CONSTRAINT "contractor_proof_export_outbox_company_export_fk" FOREIGN KEY ("company_id","export_id") REFERENCES "contractor_proof_exports"("company_id","id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "contractor_proof_exports" ADD CONSTRAINT "contractor_proof_exports_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "contractor_proof_exports" ADD CONSTRAINT "contractor_proof_exports_membership_fk" FOREIGN KEY ("membership_id","company_id") REFERENCES "user_company_memberships"("id","company_id") ON DELETE RESTRICT ON UPDATE CASCADE;