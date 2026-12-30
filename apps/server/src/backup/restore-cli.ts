// `nimbus restore <backup folder> --data <new data folder> [--database <name>] [--from <old data folder>]`
import { pool } from "../db/client.js";
import { restoreBackup } from "./restore.js";

const args = process.argv.slice(2);
const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const backup = args.find((arg, index) => !arg.startsWith("--") && !args[index - 1]?.startsWith("--"));
const data = option("--data");
const database = option("--database") ?? process.env.PGDATABASE;
if (!backup || !data || !database) {
  console.error("Usage: nimbus restore <backup folder> --data <new data folder> [--database <new database>] [--from <old data folder>]");
  process.exit(2);
}
try {
  const result = await restoreBackup({ backup, data, database, oldRoot: option("--from"), onStep: (message) => console.log(`  ${message}`) });
  console.log(`Restored ${result.assets} photos and videos and ${result.files} files from ${result.dump}.`);
  for (const path of result.without.slice(0, 10)) console.log(`  NO FILE ${path}`);
  if (result.without.length) {
    console.log(`WARNING: ${result.without.length} photos have no file. They were not in the backup (check docs/RESTORE.md).`);
    process.exitCode = 1;
  } else console.log("Done. Every photo has its file. Start Nimbus with: nimbus start");
} catch (error) {
  console.error(`Restore stopped: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
