import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import { config, readStorageFile, storageFile } from "../config.js";
import { listFiles } from "../storage/storage.js";
import { BACKED_UP_FOLDERS, BACKUP_DIR, copyChecked, STAGING } from "./backup.js";

export type RestoreResult = {
  dump: string;
  files: number;
  /** Photos and videos whose original isn't in the restored folder. The restore is only complete when this is empty. */
  without: string[];
  assets: number;
};

const inside = (parent: string, child: string) => {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

/**
 * Restores a backup into a NEW database and a NEW data folder, which may be anywhere (another disk, another machine).
 * It never overwrites: a database that already has tables, or a folder that isn't empty, is refused.
 * iCloud downloads, the iCloud login and the face models aren't in a backup; Nimbus downloads them again.
 */
export async function restoreBackup(options: {
  /** The folder chosen in Settings (the one that contains Nimbus-backup), or Nimbus-backup itself. */
  backup: string;
  /** The folder that will hold library, drive and the rest. */
  data: string;
  database: string;
  /** Where the files were when the backup was made, if backup.json is missing. */
  oldRoot?: string;
  onStep?: (message: string) => void;
}): Promise<RestoreResult> {
  const say = options.onStep ?? (() => undefined);
  const base = resolve(options.backup).endsWith(BACKUP_DIR) ? resolve(options.backup) : join(resolve(options.backup), BACKUP_DIR);
  const root = resolve(options.data);
  if (!/^[A-Za-z0-9_]+$/.test(options.database)) throw new Error("The database name may only have letters, digits and underscores.");

  const dumps = (await readdir(join(base, "db")).catch(() => [] as string[])).filter((name) => /^nimbus-.*\.dump$/.test(name)).sort();
  const dump = dumps.at(-1);
  if (!dump) throw new Error(`There is no Nimbus backup in ${base}.`);
  const saved = await readFile(join(base, "backup.json"), "utf8").then((text) => JSON.parse(text) as { root?: string }, () => null);
  const oldRoot = options.oldRoot ?? saved?.root;
  if (!oldRoot) throw new Error("This backup doesn't say where its files were. Run again with --from <the old data folder>, for example --from C:\\Nimbus-data.");

  if (inside(base, root) || inside(root, base)) throw new Error("The new data folder and the backup folder must be separate.");
  if (await readdir(root).then((entries) => entries.length > 0, () => false)) throw new Error(`${root} isn't empty. Choose a new or empty folder, nothing is overwritten.`);
  // The data folder in .env holds storage.json. If it already points somewhere else, a restore must not change that.
  const existing = readStorageFile().root;
  if (resolve(root) !== resolve(config.dataDir) && existing && resolve(existing) !== root)
    throw new Error(`${storageFile} already points to ${existing}. Move it away first, or restore with --data ${existing}.`);

  const admin = new pg.Client({ database: "postgres" });
  await admin.connect();
  const target = new pg.Client({ database: options.database });
  try {
    const exists = (await admin.query("select 1 from pg_database where datname = $1", [options.database])).rowCount! > 0;
    if (!exists) await admin.query(`create database "${options.database}"`);
    await target.connect();
    const tables = Number((await target.query("select count(*) from information_schema.tables where table_schema = 'public'")).rows[0].count);
    if (tables > 0) throw new Error(`The database "${options.database}" already has data. Restore into a new, empty database: --database <new name>.`);

    say(`Restoring the database from ${dump}...`);
    await promisify(execFile)(config.pgRestore, ["--no-owner", `--dbname=${options.database}`, join(base, "db", dump)], {
      windowsHide: true,
      env: { ...process.env, PGDATABASE: options.database },
    });

    let files = 0;
    for (const folder of BACKED_UP_FOLDERS) {
      await mkdir(join(root, folder), { recursive: true });
      for (const file of await listFiles(join(base, "files", folder))) {
        if (!file.path.endsWith(".nimbus-part")) {
          await copyChecked(join(base, "files", folder, file.path), join(root, folder, file.path));
          if (++files % 200 === 0) say(`${files} files copied...`);
        }
      }
    }

    // The paths in the database are the old ones. Matched with left() because LIKE treats a backslash as an escape.
    for (const [table, column, from, to] of [
      ["assets", "path", join(oldRoot, "library"), join(root, "library")],
      ["assets", "path", join(oldRoot, STAGING), join(root, STAGING)],
      ["imported_files", "path", join(oldRoot, "inbox", "icloud"), join(root, "inbox", "icloud")],
    ] as const)
      await target.query(`update ${table} set ${column} = $1 || substr(${column}, $3) where left(${column}, $3) = $2`, [to, from + sep, from.length + 1]);

    // A different data folder than .env says: Nimbus finds the files through storage.json.
    if (resolve(root) !== resolve(config.dataDir)) await mkdir(config.dataDir, { recursive: true }).then(() => writeFile(storageFile, JSON.stringify({ root }, null, 2)));

    const paths = (await target.query("select path from assets")).rows.map((row) => row.path as string);
    const without: string[] = [];
    for (const path of paths) if (!inside(root, path) || !(await stat(path).catch(() => null))) without.push(path);
    return { dump, files, without, assets: paths.length };
  } finally {
    await Promise.allSettled([target.end(), admin.end()]);
  }
}
