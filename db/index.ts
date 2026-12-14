import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { env } from "../lib/env";
import * as schema from "./schema";

const connectionString = env.NODE_ENV === "test" ? env.TEST_DATABASE_URL : env.DATABASE_URL;

export const pool = new pg.Pool({ connectionString });
export const db = drizzle(pool, { schema });
