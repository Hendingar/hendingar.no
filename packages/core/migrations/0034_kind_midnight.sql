ALTER TABLE "events" ADD COLUMN "categories" "category"[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
CREATE INDEX "events_categories_idx" ON "events" USING gin ("categories");