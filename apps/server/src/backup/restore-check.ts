import { execFile } from "node:child_process";
import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import { basename, join, sep } from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import { config } from "../config.js";
import { listFiles } from "../storage/storage.js";
import { BACKED_UP_FOLDERS, BACKUP_DIR, sha1, STAGING } from "./backup.js";

export type RestoreReport = {
  dump: string;
  /** Row counts per table in the live database and in the restored one. */
  tables: { name: string; live: number; restored: number }[];
  files: { live: number; restored: number; missing: string[]; different: string[] };
  /** Every photo and video in the restored database must have its original in the restored folder. `without` names the ones that don't. */
  assets: { total: number; withFile: number; without: string[] };
  ok: boolean;
};

/** Only databases and folders named like this are ever created or deleted here, never the real ones. */
const SAFE_DATABASE = /_(test|restore_check)$/;
const SAFE_FOLDER = /^nimbus-restore-check/;

const count = async (client: pg.Client, table: string) => Number((await client.query(`select count(*) from "${table}"`)).rows[0].count);

/**
 * Proves a backup works without touching the live data: restores the newest database dump into a separate database,
 * copies the backed-up files into a separate folder, and compares both with the live ones (row counts, and the size
 * and SHA-1 of every file). Both are deleted afterwards, whatever the result.
 */
export async function restoreCheck(options: {
  backup: string;
  liveRoot: string;
  restoreDatabase: string;
  restoreRoot: string;
  /** Row counts are compared too by default. Turn off when the live database keeps changing while this runs. */
  strictTables?: boolean;
  /** Only check the photos of this owner. For tests, where other data shares the database. */
  ownerId?: string;
  /** Looks at the restored database before it is deleted. */
  inspect?: (restored: pg.Client) => Promise<void>;
}): Promise<RestoreReport> {
  const { backup, liveRoot, restoreDatabase, restoreRoot, strictTables = true, ownerId, inspect } = options;
  const live = process.env.PGDATABASE;
  if (!SAFE_DATABASE.test(restoreDatabase) || restoreDatabase === live)
    throw new Error(`Refusing to use "${restoreDatabase}": a restore check only works on a database ending in _test or _restore_check.`);
  if (!SAFE_FOLDER.test(basename(restoreRoot))) throw new Error(`Refusing to use "${restoreRoot}": the folder name must start with nimbus-restore-check.`);

  const base = join(backup, BACKUP_DIR);
  const dumps = (await readdir(join(base, "db"))).filter((name) => /^nimbus-.*\.dump$/.test(name)).sort();
  const dump = dumps.at(-1);
  if (!dump) throw new Error("There is no database dump in the backup.");

  const admin = new pg.Client({ database: "postgres" });
  const liveClient = new pg.Client({ database: live });
  const restored = new pg.Client({ database: restoreDatabase });
  await admin.connect();
  try {
    await admin.query(`drop database if exists "${restoreDatabase}"`);
    await admin.query(`create database "${restoreDatabase}"`);
    await promisify(execFile)(config.pgRestore, ["--no-owner", `--dbname=${restoreDatabase}`, join(base, "db", dump)], {
      windowsHide: true,
      env: { ...process.env, PGDATABASE: restoreDatabase },
    });
    await Promise.all([liveClient.connect(), restored.connect()]);

    const names = (await liveClient.query("select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1")).rows.map(
      (row) => row.table_name as string,
    );
    const tables = [];
    for (const name of names) tables.push({ name, live: await count(liveClient, name), restored: await count(restored, name).catch(() => -1) });

    const files = { live: 0, restored: 0, missing: [] as string[], different: [] as string[] };
    for (const folder of BACKED_UP_FOLDERS) {
      await mkdir(join(restoreRoot, folder), { recursive: true });
      await cp(join(base, "files", folder), join(restoreRoot, folder), { recursive: true }).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      });
      for (const file of await listFiles(join(liveRoot, folder))) {
        files.live++;
        const name = join(folder, file.path);
        const copy = await stat(join(restoreRoot, name)).catch(() => null);
        if (!copy) files.missing.push(name);
        else if (copy.size !== file.size || (await sha1(join(restoreRoot, name))) !== (await sha1(join(liveRoot, name)))) files.different.push(name);
        else files.restored++;
      }
    }

    // The restored database still holds the live paths, so each is looked up in the restored folder instead.
    // A photo that isn't "ready" yet has its original in the staging folder, and one outside both folders has no backup at all.
    const paths = (await (ownerId ? restored.query("select path from assets where owner_id = $1", [ownerId]) : restored.query("select path from assets"))).rows.map((row) => row.path as string);
    const homes = [STAGING, "library"].map((folder) => ({ folder, prefix: join(liveRoot, folder) + sep }));
    const without: string[] = [];
    for (const path of paths) {
      const home = homes.find(({ prefix }) => path.startsWith(prefix));
      const copy = home && (await stat(join(restoreRoot, home.folder, path.slice(home.prefix.length))).catch(() => null));
      if (!copy) without.push(path);
    }
    const withFile = paths.length - without.length;

    await inspect?.(restored);
    const ok =
      (!strictTables || tables.every((table) => table.live === table.restored)) &&
      files.missing.length === 0 &&
      files.different.length === 0 &&
      without.length === 0;
    return { dump, tables, files, assets: { total: paths.length, withFile, without }, ok };
  } finally {
    await Promise.allSettled([liveClient.end(), restored.end()]);
    await admin.query(`drop database if exists "${restoreDatabase}" with (force)`).catch(() => undefined);
    await admin.end();
    await rm(restoreRoot, { recursive: true, force: true });
  }
}
