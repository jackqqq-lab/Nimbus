// `nimbus backup-verify [folder]`: reads every file in the backup, compares it with the original, and copies again any that differ.
import { storageRoot } from "../config.js";
import { pool } from "../db/client.js";
import { backupState, checkBackupTarget, runBackup } from "./backup.js";

const folder = process.argv[2] ?? (await backupState()).settings.path;
if (!folder) {
  console.error("Choose a backup folder in Settings first, or pass one: nimbus backup-verify E:\\Nimbus-backup");
  process.exit(2);
}
const result = await runBackup(await checkBackupTarget(folder), storageRoot(), undefined, undefined, { verify: true });
console.log(`Checked ${result.files} files: ${result.repaired} damaged and copied again, ${result.copied} new, ${result.failed.length} failed.`);
for (const line of result.failed.slice(0, 10)) console.log(`  ${line}`);
await pool.end();
process.exit(result.failed.length === 0 ? 0 : 1);
