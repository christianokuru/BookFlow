ALTER TYPE "public"."email_template" ADD VALUE 'owner_plan_ending';--> statement-breakpoint
ALTER TABLE "checkouts" ADD COLUMN "months" smallint DEFAULT 1 NOT NULL;