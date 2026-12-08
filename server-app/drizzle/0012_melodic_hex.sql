ALTER TABLE "trips" ADD COLUMN "accommodation_type" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "accommodation_stars" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "accommodation_room_type" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "accommodation_facilities" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "accommodation_location" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "accommodation_link" text;