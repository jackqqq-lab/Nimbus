import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { db, pool } from "./client.js";

const name = process.env.PGDATABASE;
if (!name) throw new Error("PGDATABASE is not set in the .env file");

const admin = new pg.Client({ database: "postgres" });
await admin.connect();
const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
if (!rowCount) {
  await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(name)} ENCODING 'UTF8' TEMPLATE template0`);
  console.log(`Database ${name} created.`);
}
await admin.end();

await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });
await pool.end();
console.log("Database ready.");
