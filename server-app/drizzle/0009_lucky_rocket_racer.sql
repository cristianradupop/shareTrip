CREATE TABLE "organizer_ratings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"reviewer_id" text NOT NULL,
	"organizer_id" text NOT NULL,
	"stars" integer NOT NULL,
	"comment" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "organizer_ratings_trip_reviewer_key" UNIQUE("trip_id","reviewer_id"),
	CONSTRAINT "organizer_ratings_stars_check" CHECK ("organizer_ratings"."stars" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "organizer_ratings" ADD CONSTRAINT "organizer_ratings_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizer_ratings" ADD CONSTRAINT "organizer_ratings_reviewer_id_user_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizer_ratings" ADD CONSTRAINT "organizer_ratings_organizer_id_user_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organizer_ratings_organizer_created_idx" ON "organizer_ratings" USING btree ("organizer_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);