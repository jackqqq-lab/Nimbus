import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

// Koneksi memakai variabel PGHOST, PGUSER, PGPASSWORD, dan seterusnya dari .env.
export const pool = new pg.Pool();
export const db = drizzle(pool, { schema });
