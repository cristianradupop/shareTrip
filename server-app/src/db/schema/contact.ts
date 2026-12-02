import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Messages from the public contact form. No foreign keys: senders need no account.
export const contactMessages = pgTable(
  "contact_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    topic: text("topic").notNull(),
    message: text("message").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("contact_messages_created_idx").on(t.createdAt)],
);
