# Nimbus Product Requirements (PRD)

> Last updated: 30 Dec 2026 · Owner: jackqqq · Stage: in development, no stable release
> Checked against commit `9ff92b9` plus the uncommitted backup, restore, worker health and storage changes.

This document says what Nimbus is, what it must do, and what state each part is in. The code decides what exists; this document decides what is wanted. How Nimbus looks is in [`design-system.md`](../design-system.md), and how to run it is in [`README.md`](../README.md).

**Update rule:** every change to a feature, a behavior, or a product decision updates this document in the same piece of work, including the [change log](#13-change-log). The rule for Claude is in [`CLAUDE.md`](../CLAUDE.md).

## Status words

| Status | Meaning |
|---|---|
| **Done** | Finished in the code |
| **Partly** | In the code, with a known gap written next to it |
| **In progress** | Work has started in the code but isn't finished |
| **Planned** | Decided by the owner, not in the code |
| **Postponed** | Decided by the owner to wait. Code may already exist |
| **Proposed** | A suggestion the owner has not approved. Don't build it yet |
| **Removed** | Taken out on purpose. Don't bring it back without a new decision |

"Done" means the code is there. It doesn't mean it has been tested with a large real library.

## 1. Summary

Nimbus is a private cloud for photos, videos, and files that runs on the user's own Windows computer, without Docker. It gives a feel similar to iCloud Photos and Google Photos, plus a Drive for ordinary files, while every original stays on the user's own disk.

**The problem:** photo services keep the originals on someone else's server. File Explorer keeps them local, but finding something among thousands of photos and videos is hard, and there is no easy way to open them from elsewhere.

## 2. Direction

Decided by the owner:

1. The system must run reliably first: localhost and desktop come before everything else.
2. Nimbus is a limited open source project. Users can report bugs and suggestions, or fork it and publish their fixes.
3. Windows first, then Linux, so it can be installed on a private VPS or NAS.
4. iCloud is optional, a help for people with Apple devices. Google sync comes later.
5. Drive stays, because it gives direct previews and can later be reached from anywhere.
6. Optimization happens once everything is safe, and before deployment. UI/UX work is last.
7. The final install must be easy for the public: no manual setup of the database, `.env`, or AI models, and no iCloud sign-in through PowerShell.

## 3. Users

| User | Needs | When |
|---|---|---|
| The owner, on one Windows PC | Move photos out of iCloud, browse them, never lose one | Now |
| Other Windows users | Install and start without technical setup | After the installer |
| VPS or NAS users | A Linux version | Later |
| People who receive a share link | Open one album or file, nothing else | Postponed |

The code allows exactly one account per installation.

## 4. Principles that must always hold

1. **Never lose an original.** If something fails halfway, the original must still exist, and the database must point to it.
2. **Never delete anything in the real iCloud account.** Nimbus only copies.
3. **Say exactly what a delete removes.** Permanent deletion is always confirmed.
4. **A photo that was permanently deleted doesn't come back** through a later sync.
5. **Repeating an import is safe.** Files that are already there are skipped.
6. **Photos, videos, and faces stay on the computer.** The few outside requests are listed in [section 8](#8-privacy-and-security).

## 5. Features

### 5.1 Library

| Feature | Behavior | Status |
|---|---|---|
| Timeline | By day, month, year, or all. Shows photos at their own ratio, with an adjustable thumbnail size | Done |
| Type filter | All, Photos, Live, Videos | Done |
| Jump to month | A year-and-month window with covers, and a scroll ruler | Done |
| Viewer | Zoom, thumbnails row, info panel, full screen, download menu | Done. Has no automated test |
| Favorites and albums | Deleting an album never deletes its photos | Done |
| Hidden | Leaves the Library and asks for the account password to open | Partly: only the web page asks. The API returns hidden items to any signed-in session |
| Memories | Photos from the same date in earlier years | Done |
| Map | Groups photos that have a location | Done. Needs the internet for map tiles |
| Selection | Ctrl or Shift+click, Ctrl+A, Ctrl+D, right-click menu | Done |
| Download | Original, most compatible (JPEG or MP4 H.264), Live Photo ZIP, album or selection ZIP | Done |
| Photo search | Search bar and AI content search | **Removed.** The API still accepts an unused `q` filter for file and camera names |

### 5.2 Live Photo

| Feature | Behavior | Status |
|---|---|---|
| Automatic pairing | By `ContentIdentifier`. Without one, by the same name, at most 5 seconds apart, and a video of at most 6 seconds | Done |
| Manual pairing | Combine or separate by hand. The automatic pairing doesn't undo that choice | Done |
| Playback | Plays when the pointer is over the photo. Can be turned off in Settings | Done |

### 5.3 People

| Feature | Behavior | Status |
|---|---|---|
| Grouping | Faces are found and compared on the computer. A person shows once they are in 2 photos or have a name. Two faces are the same person at a cosine similarity of 0.54 or more, measured on LFW | Done, after pressing **Scan faces** |
| Editing | Name, merge, move photos to a new person, delete the grouping | Done |
| Starting | The **Scan faces** button on the People page downloads the models (about 39 MB, once) and starts scanning, so nobody uses a terminal. The button is the user's consent to that one download. After that, new photos are scanned by themselves every 15 seconds. A progress card shows the download and the scan, and toasts say when a scan of 20 or more photos has finished or the download failed | Done |
| Model | YuNet (MIT) finds faces and 5 landmarks, SFace (Apache 2.0) makes a 128-number vector from the aligned 112x112 face. Both come from OpenCV Zoo, pinned to one commit and checked by SHA-256. License texts are in `THIRD_PARTY_NOTICES.md` | Done |
| Changing the model | Photos analyzed by another model are analyzed again in the background, newest first, and it continues after a restart. The People page keeps the old groups until all photos are done. Then, in one step, people with a name keep their id and name (matched by the position of the face in the same photo), the old faces are deleted, and the new model is shown. Vectors of different models are never compared | Done |
| Doubtful matches | When a new group could be two named people, nothing is guessed: faces with an exact match go to their person, the rest stay a group and the People page asks "Is this {name}?" (Yes merges, No drops the question) | Done |
| Not kept | A name is kept only if the new model finds at least one face of that person. Merges and splits of unnamed people are not recorded, so unnamed groups are made again from scratch | Known limit |

### 5.4 Trash and permanent deletion

| Feature | Behavior | Status |
|---|---|---|
| Trash | Items stay 30 days, then are permanently deleted. The Trash page asks for the password | Done. The page lock has the same gap as Hidden |
| Permanent delete | Asks for the password, checked by the server. Removes the original, thumbnail, preview, and converted video | Done |
| iCloud photos | Also removes the downloaded copy in `inbox/icloud`, and keeps a record so the next sync skips the file | Done |
| iCloud notice | Every library delete message says "Your photos in iCloud are not deleted." | Done |
| Delete failed items | Shows how many files will go, and warns if Nimbus may hold the only copy | Partly: it still skips the Trash and doesn't ask for the password |

### 5.5 Import

| Feature | Behavior | Status |
|---|---|---|
| Upload | Files or a whole folder, by button or drag and drop | Done |
| Folder or Apple ZIP | Chosen through File Explorer. The source is only read. Apple's CSV gives dates and favorites | Done, Windows only |
| Same names in a ZIP | If details conflict, neither photo gets them. The date then comes from the file | Done |
| Watch folder | Files in `inbox/watch` are imported within a minute or two, then removed from it once they are in the library | Done |
| iCloud | Uses `icloudpd`. Imports while downloading, and can check every hour | Partly: needs a separate install and a sign-in through PowerShell. A complete import with a real account hasn't been confirmed |
| Cancel | Keeps what was imported. Cancelling iCloud also turns the hourly check off | Done |
| Duplicates | Recognized by content (SHA-1), not by name | Done |
| Google sync | Bring photos over from a Google account | Planned, later |
| iPhone over USB | Import directly with a cable | Proposed |

Accepted types are HEIC, HEIF, JPG, PNG, WebP, GIF, AVIF, TIFF, MOV, MP4, and M4V. iCloud's edited copies (`-adjusted`) are skipped and the original is used.

### 5.6 Processing

| Feature | Behavior | Status |
|---|---|---|
| Queue | Two files at a time, continues after a restart, and retries a failed file twice | Done |
| Results | Metadata, a 720 px thumbnail, a preview of up to 2048 px, and an MP4 of up to 1920 px. HDR video is converted to SDR | Done |
| Stop and retry | Unfinished files can be stopped, then retried | Done |

### 5.7 Drive

| Feature | Behavior | Status |
|---|---|---|
| Files and folders | Create, rename, move, preview, download, and search by name in the open folder | Done |
| Upload | Resumes after an interruption. Unfinished uploads are removed after 7 days | Done |
| Trash | Separate from the photo Trash, also 30 days | Done. Permanent deletion asks for confirmation, not the password |

### 5.8 Storage and backup

| Feature | Behavior | Status |
|---|---|---|
| Move all data | Copies to another folder or drive first, then points the records of the library, the unfinished files (`inbox/manual`) and the iCloud downloads at the new place in one step. The old data stays until the owner deletes it. Tested through to deleting the old folders | Done |
| iCloud and upload inbox beside the library | Lets a download and its library file share the same disk space through a hardlink. Moves with the other data | In progress: see [section 7](#7-known-problems) |
| Daily database dump | The last 7 are kept next to the library | Done. Protects against mistakes, not against the disk failing |
| Backup to another disk | Optional. The owner chooses a folder and a schedule (off, daily, weekly) or presses **Back up now**. Copies the database dump, `library`, `drive`, `drive-trash` and the unfinished originals in `inbox/manual`. The folder must be on a different **physical** disk (a second partition of one disk is refused; a disk Windows can't identify is allowed). Each file is copied to a `.nimbus-part` file, compared by SHA-1 and only then renamed, so a cut-off copy is never taken for a good one. Nothing is ever deleted from the backup. Each backup writes `backup.json` with the original data folder | Done |
| Check backup | **Check backup** in Settings (or `nimbus backup-verify`) reads every file in the backup, compares it with the original and copies again the ones that differ, because the same size doesn't prove the same contents | Done |
| A backup cut off by a shutdown | Is tried again at the next start, also when the schedule is Off. A check stays a check | Done |
| Restore | `nimbus restore <backup> --data <folder> [--database <name>]` restores into a new database and a new or empty data folder, anywhere. It refuses while Nimbus runs, a database that has tables, a folder that isn't empty and a `storage.json` that points elsewhere. It rewrites the paths and writes `storage.json` when the folder differs, then fails if any photo has no file. Guide: [`docs/RESTORE.md`](RESTORE.md) | Done |
| Restore test | `nimbus restore-test` restores into a throwaway database and folder, compares row counts and file hashes, and fails if any photo or video has no file | Done |
| Not in a backup | iCloud downloads and login, thumbnails, converted videos, face models, files still in the watch folder. A file in `inbox/manual` that is processing is copied but is not removed from the backup afterwards | Done (limit) |

### 5.9 Account, settings, and running

| Feature | Behavior | Status |
|---|---|---|
| Account | One account, created on first open, with a password of at least 10 characters | Done |
| Settings | Theme, Live Photo playback, storage location, sign out | Done |
| Language | English only. Adding another needs a messages file | Done |
| `nimbus` command | Setup, start, stop, status, logs, autostart, and a health check | Done |
| Windows installer | No manual database, `.env`, AI model, or PowerShell steps | Planned |
| Linux, VPS, and NAS | Folder picker and process control are Windows only today | Planned, after Windows |

### 5.10 Access from elsewhere

| Feature | Behavior | Status |
|---|---|---|
| Phone layout | A responsive layout exists | Postponed until desktop runs smoothly |
| Tailscale | Private access from a phone | Postponed. Setup is described in the README |
| Share links | An album, photo, file, or folder, for 1 to 90 days, with an optional password | Postponed, **but still active**: the menu shows it, and `nimbus start` and `npm run dev` still start its server |

## 6. Main flows

These must work from start to finish without losing a file.

1. **First use:** create the account, import or upload, then see the photos in the timeline as they finish.
2. **Copy from iCloud:** save the Apple email, sign in once, press Copy now. Photos appear while the download continues. Running it again adds only new files.
3. **Delete and restore:** delete, confirm, find it in the Trash, restore. The photo returns with its Live Photo video and albums.
4. **Permanent delete:** enter the password. The files on this computer are gone, iCloud is untouched, and the next sync doesn't bring the photo back.
5. **Move the storage:** choose an empty folder, wait for the copy, check it, then delete the old data.

## 7. Known problems

### Found on 30 Dec 2026, status in the code

| # | Problem | Status in the code | Automated test |
|---|---|---|---|
| 1 | Permanently deleted iCloud photos came back | Fixed | Yes, needs a test database |
| 2 | `icloudpd` kept running after a worker restart | Fixed: stopped with the worker, or on the next start. Interrupted imports are marked failed | Yes for stopping the process |
| 3 | A locked file in the watch folder stopped the worker | Fixed: skipped and tried again | No |
| 4 | A file move was unsafe when the database failed | Fixed: the file goes back to where it was | Yes |
| 5 | Two photos with one name in an Apple ZIP shared a date and favorite | Fixed by using neither when they conflict | Yes |
| 6 | "Delete failed items" deleted permanently without a clear warning | Partly: clear confirmation added. Still no Trash or password | Only for the counts |
| 7 | iCloud downloads filled drive C while the library was on D | In progress, uncommitted | Yes, uncommitted |

The tests were read, not run, when this document was written.

### Still open

- **Upgrading an installation that already moved its library (problem 7).** The uncommitted code reads `inbox/icloud` beside the library, but doesn't move the old folder or update the paths in `imported_files`. Unless both are done by hand, `icloudpd` downloads everything again, and permanently deleted photos can come back.
- **Moving storage breaks hardlinks.** Files are copied one by one, so after a move each iCloud photo in both the inbox and the library takes space twice.
- **Hidden and Trash are locked only in the web page,** not in the API.
- **Share links are postponed but still visible and running.**
- **A backup is only as safe as its disk.** Nimbus refuses the same physical disk, but can't tell when Windows hides the disk number (some USB bridges); then the owner must choose a truly separate disk.
- **The backup keeps staging copies.** The original of a photo that was processing when a backup ran stays in `files/inbox/manual` even after the photo moved to `library`, so that folder can hold duplicates.
- **The face model change drops people.** A named person whose faces the new model never finds is deleted by clean-up.
- **Performance with thousands of photos is unmeasured.**
- **There is no `LICENSE` file,** so others don't yet have permission to reuse or fork the code.

## 8. Privacy and security

- The API, the web app, and the share server listen only on `127.0.0.1`.
- Every API route needs a session, except signing in, first setup, and the sign-in status. A session lasts 30 days.
- Five wrong passwords lock sign-in for one minute.
- The Apple password is typed in PowerShell and kept by Windows Credential Manager, not by Nimbus.
- `icloudpd` must never receive `--delete-after-download` or `--keep-icloud-recent-days`. A test checks this.
- Personal photos, `.env`, and session data must never enter Git.

**Requests that leave the computer:**

| Destination | What is sent | When |
|---|---|---|
| OpenStreetMap Nominatim | The photo's coordinates | Opening the info of a photo that has a location, until the place name is saved |
| OpenStreetMap tiles | The map area being viewed | Opening the Map |
| Apple, through `icloudpd` | The iCloud sign-in and download | Only when the user turns on or starts iCloud import |
| GitHub (OpenCV Zoo) | A model download, no photos | Pressing **Scan faces** (or running `npm run models`) |

## 9. Quality requirements

| Area | Requirement | State |
|---|---|---|
| Data safety | A restart, a locked file, or a lost database connection never loses an original | Known cases above are handled. Not proven with a long real import |
| Repeatability | An interrupted import can be run again | Done |
| Large libraries | The grid draws only what is visible. A target for speed and minimum hardware is still needed | Partly: not measured |
| Testing | Every data-loss fix has a test, run on a separate database and data folder | Partly: see problems 3 and 6 |
| Accessibility | Follow [`design-system.md`](../design-system.md) | Not audited for this document |

## 10. Technical limits

- Node.js 24.7 or newer, PostgreSQL, ExifTool, and ffmpeg. `icloudpd` only for iCloud.
- Next.js for the web, NestJS for the API, Drizzle for the database, and pg-boss for the queue.
- Four processes: API and entry point (3000), web (3001), share links (3100), and the worker.
- The data drive should be NTFS, because hardlinks don't work on FAT32.
- Use `nimbus start` for real data. `npm run dev` restarts the worker when files change, which interrupts an import.

## 11. Roadmap

**Decided order**

1. Make the system safe and reliable on localhost and desktop. *Now.*
2. Optimize, before deployment.
3. UI/UX, last.

The installer, phone access, Linux, and Google sync are wanted later. Their exact order isn't decided.

**Proposed detail (not approved)**

1. Finish moving the iCloud inbox to the library's drive.
2. Complete one import with a real iCloud account.
3. Back up photos to another disk and test the restore. (Done in code and tests; the owner still has to try it with a real second disk.)
4. Test with 10,000 photos in separate data.
5. Optimize from those results.
6. UI/UX.
7. Windows installer.

**Proposed release check (not approved):** no photo is lost in any main flow, a restore from backup works, the timeline stays smooth with 10,000 photos, and the owner has used Nimbus daily for two weeks.

## 12. Decisions

### Made

| Date | Decision | Reason |
|---|---|---|
| 30 Dec 2026 | Localhost and desktop first. Phone, Tailscale, and share links wait | The system must run smoothly first |
| 30 Dec 2026 | Optimization after everything is safe, UI/UX last | Same |
| 30 Dec 2026 | iCloud is optional, Google sync later | Not everyone uses Apple devices |
| 30 Dec 2026 | Limited open source, Windows then Linux | Others can report, fix, and host it themselves |
| 30 Dec 2026 | Drive stays | File Explorer gets hard to use with 1,000+ photos and videos, and isn't reachable from anywhere |
| 30 Dec 2026 | Interface and project documents in English | Owner's request, recorded in `design-system.md` |
| 30 Dec 2026 | Face models: YuNet and SFace replace `buffalo_s` | `buffalo_s` is for non-commercial use only; YuNet is MIT and SFace is Apache 2.0 |
| 20 Dec 2026 | Photo search removed, face recognition stays | Photos are filtered by type, search is only for files |

### Open

| Question | Why it matters |
|---|---|
| Which open source license, and what does "limited" allow? | Needed before others can legally fork |
| Should "Delete failed items" use the Trash or a password? | It is the one library delete without either |
| Hide share links and stop their server for now? | They are postponed but still active |
| Which second disk will hold the real backup? | The disk this laptop has for D and E is one physical disk, so a backup on E is refused |

### Where other documents differ from the code or newer decisions

| Document | It says | Current state |
|---|---|---|
| README, "Opening it from a phone" | Nimbus is only opened through Tailscale | Localhost is the focus. Tailscale is postponed |
| README and the Settings text | The import folders stay in `DATA_DIR` | The uncommitted change moves the iCloud and upload inboxes beside the library. Only the watch folder and unfinished Drive uploads stay |
| `design-system.md`, principle 6 | Phone first | Desktop first |

## 13. Change log

Add the newest change at the top.

| Date | Change |
|---|---|
| 30 Dec 2026 | Hardening of backup and storage: backups refuse the same physical disk; copies go through `.nimbus-part` and SHA-1 and **Check backup** / `nimbus backup-verify` finds same-size damage; unfinished originals (`inbox/manual`) are backed up and the restore check fails when a photo has no file; a storage move also updates `inbox/manual` paths; `nimbus start` runs migrations first and `nimbus migrate` exists; the worker writes a heartbeat, `GET /health` reports it and the web shows a warning when the worker is down; exiftool process errors no longer stop the worker; an iCloud file of a permanently deleted photo is deleted when downloaded again (`imported_files.purged_at`, migration 0007); `nimbus restore` and `docs/RESTORE.md`; an interrupted backup is retried even when the schedule is Off. |
| 30 Dec 2026 | **Scan faces** button, in-app model download with progress and result toasts; no command needed. `POST /people/scan`, `installing` and `installFailed` in the analysis status. |
| 30 Dec 2026 | Face recognition moved from `buffalo_s` to YuNet and SFace with a resumable re-analysis, name keeping and a confirm step. New `faces.model`, `assets.faces_model`, `person_suggestions` and `THIRD_PARTY_NOTICES.md`. |
| 30 Dec 2026 | First version, written from the current code and the owner's decisions. |
