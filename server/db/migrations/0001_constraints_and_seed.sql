CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
-- The authoritative guard against double booking. Two overlapping live bookings
-- for the same staff member cannot be committed, whatever the application does.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist ("staff_id" WITH =, tstzrange("starts_at", "busy_until", '[)') WITH &&)
  WHERE ("status" IN ('pending', 'confirmed', 'completed'));
--> statement-breakpoint
-- Tenant-safe image references; only the asset column is cleared on delete.
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_logo_fk"
  FOREIGN KEY ("id", "logo_asset_id") REFERENCES "media_assets" ("business_id", "id") ON DELETE SET NULL ("logo_asset_id");
--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_image_fk"
  FOREIGN KEY ("business_id", "image_asset_id") REFERENCES "media_assets" ("business_id", "id") ON DELETE SET NULL ("image_asset_id");
--> statement-breakpoint
-- The money ledger is append-only: corrections are new rows, never edits.
-- Only a pending gateway transaction may still settle.
CREATE FUNCTION "payment_transactions_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" <> 'pending'
     OR NEW."amount_minor" <> OLD."amount_minor" OR NEW."kind" <> OLD."kind"
     OR NEW."payment_id" <> OLD."payment_id" OR NEW."business_id" <> OLD."business_id" THEN
    -- Allow only the FK-driven clearing of recorded_by when a user is deleted.
    IF NEW."recorded_by" IS NULL AND to_jsonb(NEW) - 'recorded_by' = to_jsonb(OLD) - 'recorded_by' THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'payment_transactions is append-only' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER "payment_transactions_append_only" BEFORE UPDATE ON "payment_transactions"
  FOR EACH ROW EXECUTE FUNCTION "payment_transactions_guard"();
--> statement-breakpoint
INSERT INTO "plans" ("id", "name", "tagline", "price_minor", "max_bookings_per_month", "max_services", "max_staff", "features", "sort_order") VALUES
  ('free', 'Free', 'Get your booking page live', 0, 30, 3, 1, '{"removeBranding": false, "customBrandColor": false, "teamMembers": false}', 0),
  ('starter', 'Starter', 'For solo professionals', 500000, 150, 15, 2, '{"removeBranding": false, "customBrandColor": true, "teamMembers": true}', 1),
  ('professional', 'Professional', 'For growing studios', 1200000, 600, 50, 8, '{"removeBranding": true, "customBrandColor": true, "teamMembers": true}', 2),
  ('business', 'Business', 'For busy teams', 2500000, NULL, NULL, NULL, '{"removeBranding": true, "customBrandColor": true, "teamMembers": true}', 3)
ON CONFLICT ("id") DO NOTHING;
