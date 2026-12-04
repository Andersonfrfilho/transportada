CREATE TABLE "contractor_assistant_questions" (
	"id" uuid PRIMARY KEY,
	"company_id" uuid NOT NULL,
	"contractor_id" uuid,
	"asked_by_user_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"text" varchar(300) NOT NULL,
	"normalized_text" text NOT NULL,
	"tokens" text[] NOT NULL,
	"signature" text NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"answer_text" varchar(2000),
	"answered_by_user_id" uuid,
	"answered_at" timestamp with time zone,
	"answer_read_at" timestamp with time zone,
	"automation_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"handled_at" timestamp with time zone,
	CONSTRAINT "contractor_assistant_questions_status_check" CHECK ("status" in ('answered', 'automated', 'dismissed', 'pending')),
	CONSTRAINT "contractor_assistant_questions_handled_check" CHECK (("status" = 'pending') = ("handled_at" is null)),
	CONSTRAINT "contractor_assistant_questions_answered_check" CHECK (("status" = 'answered') = ("answer_text" is not null and "answered_by_user_id" is not null and "answered_at" is not null)),
	CONSTRAINT "contractor_assistant_questions_read_check" CHECK ("answer_read_at" is null or "status" = 'answered')
);
--> statement-breakpoint
CREATE INDEX "contractor_assistant_questions_company_status_idx" ON "contractor_assistant_questions" ("company_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "contractor_assistant_questions_company_signature_idx" ON "contractor_assistant_questions" ("company_id","signature");--> statement-breakpoint
CREATE INDEX "contractor_assistant_questions_user_idx" ON "contractor_assistant_questions" ("company_id","asked_by_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "contractor_assistant_questions_pending_dedup_idx" ON "contractor_assistant_questions" ("company_id","asked_by_user_id","normalized_text") WHERE "status" = 'pending';--> statement-breakpoint
ALTER TABLE "contractor_assistant_questions" ADD CONSTRAINT "contractor_assistant_questions_company_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "contractor_assistant_questions" ADD CONSTRAINT "contractor_assistant_questions_membership_fk" FOREIGN KEY ("membership_id","company_id") REFERENCES "user_company_memberships"("id","company_id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "contractor_assistant_questions" ADD CONSTRAINT "contractor_assistant_questions_contractor_fk" FOREIGN KEY ("company_id","contractor_id") REFERENCES "contractors"("company_id","id") ON DELETE RESTRICT ON UPDATE CASCADE;