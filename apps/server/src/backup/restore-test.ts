// `nimbus restore-test [folder]`: backs up (if needed), restores into a separate database and folder, compares, and cleans up.
import { join } from "node:path";
import { storageRoot } from "../config.js";
import { pool } from "../db/client.js";
import { backupState, checkBackupTarget, runBackup } from "./backup.js";
import { restoreCheck } from "./restore-check.js";

const folder = process.argv[2] ?? (await backupState()).settings.path;
if (!folder) {
  console.error("Choose a backup folder in Settings first, or pass one: nimbus restore-test E:\\Nimbus-backup");
  process.exit(2);
}
const target = await checkBackupTarget(folder);
const root = storageRoot();

console.log(`Backing up ${root} to ${target} (files already there are skipped)...`);
const result = await runBackup(target, root);
console.log(`Backup: ${result.files} files, ${result.copied} copied now, ${result.failed.length} failed.`);
for (const line of result.failed.slice(0, 5)) console.log(`  ${line}`);

console.log("Restoring into a separate database and folder, then comparing...");
const report = await restoreCheck({
  backup: target,
  liveRoot: root,
  restoreDatabase: "nimbus_restore_check",
  restoreRoot: join(target, `nimbus-restore-check-${Date.now()}`),
});
console.log(`Dump: ${report.dump}`);
for (const table of report.tables) console.log(`  ${table.live === table.restored ? "ok  " : "DIFF"} ${table.name}: live ${table.live}, restored ${table.restored}`);
console.log(`Files: ${report.files.restored} of ${report.files.live} match by size and SHA-1 (${report.files.missing.length} missing, ${report.files.different.length} different).`);
console.log(`Photos: ${report.assets.withFile} of ${report.assets.total} photos and videos have their original in the restored folder.`);
for (const path of report.assets.without.slice(0, 10)) console.log(`  NO FILE ${path}`);
if (report.assets.without.length > 10) console.log(`  ...and ${report.assets.without.length - 10} more`);
console.log(report.ok ? "RESULT: the backup restores correctly. The test database and folder were deleted." : "RESULT: FAILED. The test database and folder were deleted.");
await pool.end();
process.exit(report.ok && result.failed.length === 0 ? 0 : 1);
