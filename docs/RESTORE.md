# Restoring Nimbus from a backup

A backup is the folder `Nimbus-backup` inside the folder you chose in Settings. It holds the newest database dumps (`db/`), every photo, video and Drive file that can't be made again (`files/`), and `backup.json`, which records where the files were.

Restoring **never overwrites**. It needs a new, empty database and a new or empty data folder, so a mistake can't destroy what you still have.

## When your disk failed or you moved to a new machine

1. Install Nimbus and run `nimbus setup` (PostgreSQL must be running, and `.env` filled in as in the README).
2. Plug in the backup disk.
3. Make sure Nimbus is stopped (`nimbus stop`).
4. Restore. The data folder can be anywhere, also a different drive than before:

   ```
   nimbus restore E:\Nimbus-backup --data D:\Nimbus-data --database nimbus
   ```

   - The first value is the folder you chose in Settings (or `Nimbus-backup` itself).
   - `--data` is where `library`, `drive` and the other folders will be created. It must be empty or not exist.
   - `--database` is the database to fill. It is created if missing and must have no tables. Leave it out to use `PGDATABASE` from `.env`.
   - `--from C:\Nimbus-data` is only needed when `backup.json` is missing (a backup made by an older version): the folder the data was in before.

5. The command prints each step and ends with `Done. Every photo has its file.` If it prints `NO FILE` lines, those photos were not in the backup. It exits with code 1 in that case.
6. If `--data` is not the folder `DATA_DIR` in `.env` points to, the command writes `storage.json` there, so Nimbus finds the files. Then run `nimbus start`.

## What is not in a backup

- **iCloud downloads and the iCloud login.** Sign in again in Settings. Photos already in the library are not imported twice; a file iCloud downloads again for a photo that is already in the library is deleted from the download folder.
- **Thumbnails and converted videos.** They are made again when needed.
- **Face models.** Use "Scan faces" in People; the models are downloaded again.
- **Files in the watch folder that Nimbus hadn't picked up yet.**

## When something goes wrong

| Message | What to do |
|---|---|
| `Nimbus is running` | Run `nimbus stop`. |
| `isn't empty` | Choose an empty folder for `--data`. Nothing is overwritten. |
| `already has data` | Use `--database <new name>`, then set `PGDATABASE` in `.env` to it. |
| `storage.json already points to` | An old `storage.json` is in the data folder from `.env`. Move it away, or restore into the folder it names. |
| `NO FILE` lines | Those files weren't in the backup. Run `nimbus backup-verify` on the backup if you suspect damage, or restore from an older disk. |

## Check a backup before you need it

- `nimbus restore-test` restores into a throwaway database and folder, compares counts and file hashes with the live data, fails if any photo has no file, and deletes everything it made.
- `nimbus backup-verify` (or **Check backup** in Settings) reads every file in the backup and copies again any that were damaged.
