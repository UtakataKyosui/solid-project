import { sqliteTable, text } from "void/schema-d1";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  title: text("title").notNull(),
});
