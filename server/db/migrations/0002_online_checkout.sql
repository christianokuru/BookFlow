ALTER TYPE "public"."email_template" ADD VALUE 'owner_payment_received';--> statement-breakpoint
ALTER TYPE "public"."email_template" ADD VALUE 'owner_payout_changed';--> statement-breakpoint
CREATE TABLE "business_slug_aliases" (
	"slug" text PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checkouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"payment_id" uuid,
	"plan_id" text,
	"provider" "payment_provider" NOT NULL,
	"reference" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"platform_fee_minor" bigint DEFAULT 0 NOT NULL,
	"url" text,
	"status" text DEFAULT 'open' NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkouts_reference_unique" UNIQUE("reference"),
	CONSTRAINT "checkouts_target" CHECK (("checkouts"."purpose" = 'booking' AND "checkouts"."payment_id" IS NOT NULL AND "checkouts"."plan_id" IS NULL)
    OR ("checkouts"."purpose" = 'subscription' AND "checkouts"."plan_id" IS NOT NULL AND "checkouts"."payment_id" IS NULL)),
	CONSTRAINT "checkouts_amounts" CHECK ("checkouts"."amount_minor" > 0 AND "checkouts"."platform_fee_minor" >= 0 AND "checkouts"."platform_fee_minor" <= "checkouts"."amount_minor")
);
--> statement-breakpoint
CREATE TABLE "payout_accounts" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"provider" "payment_provider" NOT NULL,
	"subaccount_code" text NOT NULL,
	"bank_name" text NOT NULL,
	"account_name" text NOT NULL,
	"account_last4" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payout_accounts_last4" CHECK ("payout_accounts"."account_last4" ~ '^[0-9]{4}$')
);
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "online_fee_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "business_slug_aliases" ADD CONSTRAINT "business_slug_aliases_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_payment_fk" FOREIGN KEY ("business_id","payment_id") REFERENCES "public"."payments"("business_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "slug_aliases_business_idx" ON "business_slug_aliases" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "checkouts_business_idx" ON "checkouts" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "checkouts_payment_idx" ON "checkouts" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "checkouts_open_idx" ON "checkouts" USING btree ("created_at") WHERE "checkouts"."status" = 'open';--> statement-breakpoint
-- BookFlow's flat fee on each online customer payment; higher plans pay less.
UPDATE "plans" SET "online_fee_minor" = CASE "id" WHEN 'free' THEN 20000 WHEN 'starter' THEN 10000 WHEN 'professional' THEN 5000 ELSE 0 END;
