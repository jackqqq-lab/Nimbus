import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

// The connection uses the PGHOST, PGUSER, PGPASSWORD, and other variables from .env.
export const pool = new pg.Pool();
export const db = drizzle(pool, { schema });
