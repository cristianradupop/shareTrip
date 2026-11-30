CREATE TABLE "identity_verifications" (
	"user_id" text PRIMARY KEY NOT NULL,
	"doc_type" text NOT NULL,
	"mrz_format" text NOT NULL,
	"issuing_country" text NOT NULL,
	"expires_on" date NOT NULL,
	"mrz_surname" text NOT NULL,
	"mrz_given_names" text NOT NULL,
	"doc_hash" text NOT NULL,
	"image_path" text NOT NULL,
	"verified_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "identity_verifications" ADD CONSTRAINT "identity_verifications_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "identity_verifications_doc_hash_idx" ON "identity_verifications" USING btree ("doc_hash");