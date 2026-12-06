import { customType } from "drizzle-orm/pg-core";

/** Fractional-index rank. The "C" collation keeps byte-wise ordering stable. */
export const rankText = customType<{ data: string }>({
  dataType() {
    return 'text COLLATE "C"';
  },
});
