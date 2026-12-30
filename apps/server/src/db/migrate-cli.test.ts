import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import pg from "pg";

const cli = fileURLToPath(new URL("../../../../bin/nimbus.mjs", import.meta.url));
const NAME = "nimbus_migrate_test";
const runCli = (env: Record<string, string>) =>
  spawnSync(process.execPath, [cli, "migrate"], { env: { ...process.env, ...env }, encoding: "utf8", timeout: 120_000 });

async function dropDatabase() {
  const admin = new pg.Client({ database: "postgres" });
  await admin.connect();
  await admin.query(`drop database if exists "${NAME}" with (force)`);
  await admin.end();
}

test("`nimbus migrate` creates and updates a database, and fails with a message when it can't reach it", { skip: process.env.PGHOST === undefined && process.env.PGUSER === undefined && "needs the PostgreSQL settings from .env" }, async () => {
  await dropDatabase();
  try {
    const worked = runCli({ PGDATABASE: NAME });
    assert.equal(worked.status, 0, worked.stdout + worked.stderr);
    const db = new pg.Client({ database: NAME });
    await db.connect();
    const tables = (await db.query("select table_name from information_schema.tables where table_schema = 'public'")).rows.map((row) => row.table_name);
    await db.end();
    for (const name of ["assets", "faces", "person_suggestions"]) assert.ok(tables.includes(name), `${name} is missing`);
    // A second run on an up-to-date database is fine.
    assert.equal(runCli({ PGDATABASE: NAME }).status, 0);

    const broken = runCli({ PGDATABASE: NAME, PGPORT: "1" });
    assert.notEqual(broken.status, 0, "an unreachable database must not look like success");
  } finally {
    await dropDatabase();
  }
});
