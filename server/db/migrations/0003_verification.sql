ALTER TYPE "public"."email_template" ADD VALUE 'owner_verification';--> statement-breakpoint
ALTER TYPE "public"."email_template" ADD VALUE 'operator_verification';--> statement-breakpoint
CREATE TABLE "verification_photos" (
	"business_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verification_photos_business_id_kind_pk" PRIMARY KEY("business_id","kind"),
	CONSTRAINT "verification_photos_kind" CHECK ("verification_photos"."kind" IN ('id', 'selfie'))
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'details_needed' NOT NULL,
	"business_name" text,
	"legal_name" text,
	"id_type" text,
	"registration_number" text,
	"profile_url" text,
	"submitted_by" uuid,
	"submitted_at" timestamp with time zone,
	"note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verifications_status" CHECK ("verifications"."status" IN ('details_needed', 'submitted', 'approved', 'refused')),
	CONSTRAINT "verifications_complete" CHECK ("verifications"."status" NOT IN ('submitted', 'approved') OR ("verifications"."business_name" IS NOT NULL
    AND "verifications"."legal_name" IS NOT NULL AND "verifications"."id_type" IS NOT NULL AND "verifications"."profile_url" IS NOT NULL AND "verifications"."submitted_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "checkouts" DROP CONSTRAINT "checkouts_target";--> statement-breakpoint
ALTER TABLE "verification_photos" ADD CONSTRAINT "verification_photos_business_id_verifications_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."verifications"("business_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_submitted_by_user_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "verifications_status_idx" ON "verifications" USING btree ("status","submitted_at");--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_target" CHECK (("checkouts"."purpose" = 'booking' AND "checkouts"."payment_id" IS NOT NULL AND "checkouts"."plan_id" IS NULL)
    OR ("checkouts"."purpose" = 'subscription' AND "checkouts"."plan_id" IS NOT NULL AND "checkouts"."payment_id" IS NULL)
    OR ("checkouts"."purpose" = 'verification' AND "checkouts"."plan_id" IS NULL AND "checkouts"."payment_id" IS NULL));