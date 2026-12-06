import { customType } from "drizzle-orm/pg-core";

/**
 * case-insensitive text. The extension is created in the first custom migration.
 * Values are lowercased on the way in so stored emails are always canonical.
 */
export const citext = customType<{ data: string; driverData: string }>({
  dataType() {
    return "citext";
  },
  toDriver(value) {
    return value.toLowerCase();
  },
  fromDriver(value) {
    return String(value);
  },
});
