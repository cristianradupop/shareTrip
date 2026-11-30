import { date, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth";

// One verified identity document per account. The document number is never stored, only
// a keyed hash of it (docHash). The image lives in a private bucket (imagePath).
export const identityVerifications = pgTable(
  "identity_verifications",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    docType: text("doc_type").notNull(),
    mrzFormat: text("mrz_format").notNull(),
    issuingCountry: text("issuing_country").notNull(),
    expiresOn: date("expires_on", { mode: "string" }).notNull(),
    mrzSurname: text("mrz_surname").notNull(),
    mrzGivenNames: text("mrz_given_names").notNull(),
    docHash: text("doc_hash").notNull(),
    imagePath: text("image_path").notNull(),
    verifiedAt: timestamp("verified_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("identity_verifications_doc_hash_idx").on(t.docHash)],
);
