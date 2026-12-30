<div align="center">

<img src="docs/logo/nimbus-banner.png" alt="Nimbus" width="420">

**A private cloud for photos, videos, and files.** Runs on your own laptop, on Windows, without Docker.

![Version](https://img.shields.io/badge/version-dev--1.0-2563eb)
![Status](https://img.shields.io/badge/status-in%20development-orange)
![Platform](https://img.shields.io/badge/platform-Windows-0078d4)
![Next.js](https://img.shields.io/badge/web-Next.js%2016-000000)
![NestJS](https://img.shields.io/badge/server-NestJS-e0234e)
![PostgreSQL](https://img.shields.io/badge/database-PostgreSQL-336791)

<img src="docs/screenshots/library-light.jpg" alt="The Nimbus gallery in the light theme" width="880">

</div>

> **Still in development.** Nimbus has no stable release yet. The look, features, and data formats are still changing, and bugs remain. Don't make it the only place your photos live: keep the originals, and back up the `DATA_DIR` folder regularly.
>
> The photos in the screenshots below are blurred on purpose.

## Why Nimbus

Services like iCloud Photos and Google Photos are convenient, but your photos live on someone else's server. Nimbus gives a similar feel (timeline, Live Photos, albums, people search, map) with every file staying on your own disk.

## What it has

**Gallery**
- A timeline by day, month, year, or all, with filters for photos, Live Photos, and videos.
- Live Photos are paired automatically and play when the pointer hovers over them.
- Jump to a month through a year-and-month window with covers, or a thin scroll ruler on the right edge.
- Favorites, Albums, Archive, Trash, Map, and "this day last year" Memories.
- People: faces are grouped on your own laptop, and never sent anywhere.
- An iCloud-style photo viewer: zoom with scrolling, move between photos with scrolling or the arrow keys, an info panel, and a download menu (Live Photo ZIP, the original file, or the most compatible one).
- Select many photos with Ctrl+click or Shift+click. Ctrl+A selects all, Ctrl+D clears the selection. Right-click opens the action menu.
- Rename an album or person by double-clicking, then confirm in a dialog.
- Download as a ZIP, or drag in files or a whole folder to upload.

**Files and sharing**
- Drive: regular folders and files with their own trash, and resumable uploads.
- Share links are served by a separate server that can only read what a link contains.

**Getting things into Nimbus**
- Import from iCloud through icloudpd, from an Apple export ZIP or folder, or through the watch folder.
- Folders and ZIPs are chosen through File Explorer, without typing a path.
- All data can be moved to another folder or drive from the Settings page.

**Feel**
- Light, dark, or system theme, with English as the language.
- Stacked notifications in the bottom-right corner, grouped by color (blue, green, yellow, red). Long processes can be collapsed and are still tracked.
- Skeletons while data loads, so the page doesn't jump.
- Can be opened from a phone through Tailscale.
- The database is backed up every day.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/library-dark.jpg" alt="The gallery in the dark theme"><br><sub>Dark theme</sub></td>
    <td width="50%"><img src="docs/screenshots/jump-to-month.jpg" alt="The jump-to-month window"><br><sub>Jump to a month, with a cover for each month</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/multi-select.jpg" alt="Several selected photos, shrunk with a blue frame"><br><sub>Selecting many photos: tiles shrink and an action bar appears at the top</sub></td>
    <td width="50%"><img src="docs/screenshots/viewer.jpg" alt="The photo viewer with a row of thumbnails"><br><sub>The photo viewer with zoom, info, download, and thumbnails</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/settings.jpg" alt="The Settings page with the storage location"><br><sub>Settings: theme, Live Photos, and the storage location</sub></td>
  </tr>
</table>

## Development status

| Part | State |
|---|---|
| Gallery, albums, favorites, archive, trash | Used daily, still being tuned |
| iCloud, folder, and ZIP import | Works. A broken or truncated ZIP is rejected with a message |
| Face recognition | Works, the model is downloaded once. The model's license is for non-commercial use only |
| Moving the storage location | New. Back up the database before moving the original photos |
| Choosing folders through File Explorer | Windows only, and the window appears on the server computer |
| Phone layout | Responsive, but not tested as well as on desktop. Jumping to a month through the ruler isn't on phones yet |
| Releases and installation | None yet. Run from source |

Visual changes are logged in [`design-system.md`](design-system.md).

## Technology

| Layer | Used |
|---|---|
| Web | Next.js 16, React 19, TypeScript, Tailwind CSS 4, TanStack Query, next-intl |
| Server | NestJS with Express, Drizzle ORM, pg-boss for the processing queue |
| Database | PostgreSQL |
| Media | ExifTool and ffmpeg |
| Faces | onnxruntime-node with the YuNet and SFace models |
| Network | Tailscale for phone access and Funnel for share links |

## Requirements

Node.js 24.7 or newer, npm, PostgreSQL, ExifTool, and ffmpeg (both on PATH).

## Running

<img src="docs/logo/nimbus-app-icon.png" alt="The Nimbus icon" width="72" align="right">

1. Copy `.env.example` to `.env`, then fill in `PGPASSWORD`.
2. Install the `nimbus` command once from the project folder: `npm link`.
3. `nimbus setup` installs packages, builds the app, and sets up the database.
4. `nimbus start`, then open http://localhost:3000 (or `nimbus open`).

Without `npm link`, use `node bin/nimbus.mjs <command>`. After the code changes, run `nimbus setup` again. For development, `npm run dev` is enough (installs packages, migrates the database, then hot-reloads the API, worker, and web).

### The `nimbus` command

`nimbus` runs the API, worker, share links, and web in the background without a terminal window. Run with no command, `nimbus` opens an interactive menu (↑↓ choose, Enter run, `q` quit). `nimbus help` lists the commands.

| Command | What it does |
|---|---|
| `nimbus setup` | Install packages, build, and set up the database |
| `nimbus start` | Start all services. Waits for PostgreSQL to be ready |
| `nimbus stop` / `nimbus restart` | Stop or restart, only the processes started by `nimbus` |
| `nimbus status` | Show the running services |
| `nimbus logs api -f` | Read a log (`api`, `worker`, `share`, `web`), `-f` to follow |
| `nimbus open` | Open Nimbus in the browser |
| `nimbus autostart on` | Start automatically at every Windows sign-in through Task Scheduler, without a window. `off` turns it off |
| `nimbus doctor` | Check Node, `.env`, ffmpeg, exiftool, PostgreSQL, and the data folder |
| `nimbus menu` | Open the interactive menu |

The default ports 3000 (API and entry point), 3001 (web), and 3100 (share links) can be changed through `PORT`, `WEB_PORT`, and `SHARE_PORT` in `.env`. Status and logs are kept in the `.nimbus/` folder, which Git ignores.

## Opening it from a phone

Nimbus is only opened through Tailscale. Once Tailscale is installed and signed in on the laptop and the phone:

```powershell
tailscale serve --bg 3000
```

## Share links

Share links are served by a separate server on port 3100 that can only read what a link contains. Only this port should be opened to the internet:

```powershell
tailscale funnel --bg --https=8443 3100
```

Set `SHARE_URL` in `.env` to the address shown, for example `https://laptop.your-tailnet.ts.net:8443`, then restart Nimbus. To close it: `tailscale funnel --https=8443 off`.

## Importing from iCloud

Install [icloudpd](https://github.com/icloud-photos-downloader/icloud_photos_downloader/releases) on PATH, or set `ICLOUDPD` in `.env` to the file's location. The Import page shows the sign-in command. Nimbus only copies, and never changes what is in iCloud.

A ZIP or folder from Apple is read through the Import page. Files placed in the watch folder (`inbox/watch` inside `DATA_DIR`) are imported automatically.

## Face recognition

The People page groups faces on the laptop. Nothing needs to be installed by hand: open **People** and press **Scan faces**. Nimbus downloads the face models once into the `models` folder inside `DATA_DIR`, and then scans every photo by itself in the background, including new ones. A card in the bottom-right corner shows the progress, and a message tells you when it is done. The only outside request is that one model download.

Two models are downloaded, both from [OpenCV Zoo](https://github.com/opencv/opencv_zoo) and checked against a SHA-256: [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) finds faces (MIT license) and [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) recognizes them (Apache 2.0 license). Their license texts are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

**Upgrading from an older Nimbus that used `buffalo_s`:** press **Scan faces** on the People page. Nimbus then analyzes every photo again in the background and can be stopped and restarted at any time. Until that finishes, the People page keeps showing the old groups. Then people you named keep their name, and the old face data is deleted. If Nimbus can't tell which named person a new group is, it asks you on the People page instead of guessing.

## Backups

The database is dumped every day to `backups/db` next to the library, and the last seven are kept. That protects against mistakes, not against the drive failing.

For that, turn on the optional **Settings > Backup to another drive**. Choose a folder on a different drive and a schedule (daily or weekly), or press **Back up now**. The folder must be on a different physical disk (two partitions of one disk are refused). Nimbus writes a `Nimbus-backup` folder there with the database dump and a copy of `library`, `drive`, `drive-trash` and the originals still being processed. Each file is copied under a temporary name, checked by SHA-1 and only then renamed. It only adds files and never deletes anything from the backup. **Check backup** (or `nimbus backup-verify`) also compares the files already there with the originals and copies again any that are damaged. Thumbnails, converted videos and iCloud downloads aren't copied because they can be made again. Nothing runs until you choose a folder. A FAT32 drive can't hold files over 4 GB; those are reported as failed.

To prove that a backup works, run `nimbus restore-test` (or `nimbus restore-test E:\Nimbus-backup`). It restores the newest dump into a separate database (`nimbus_restore_check`) and the files into a separate folder, compares row counts and the size and SHA-1 of every file with the live data, prints the result, and deletes both. The live data is only read, and it fails if any photo or video has no file.

To restore after a disk failure or on a new machine, run `nimbus restore <backup folder> --data <new data folder>`. See [docs/RESTORE.md](docs/RESTORE.md).

## Layout

- `apps/server`: the API, the entry point on port 3000, and the worker that processes photos.
- `apps/server/src/share`: the share link server on port 3100.
- `apps/web`: the Next.js interface on port 3001, opened through port 3000.
- `packages/shared`: the data shapes used by both.
- `spikes/fase-0`: an experiment in pairing Live Photos.

## Storage location

`DATA_DIR` in `.env` is the default location. From **Settings > Storage location** all data can be moved at once to another folder or drive: the original photos and videos (`library`), thumbnails and conversions (`thumbs`, `encoded-video`), Drive (`drive`, `drive-trash`), and database backups (`backups`). The import folders, AI models, and account data stay in `DATA_DIR`.

- The destination must be an empty folder (or one that doesn't exist yet) and a full path on the server computer, for example `E:\Nimbus`.
- The data is copied first. The old folder stays intact until you press **Delete old data**.
- The choice is saved in `DATA_DIR\storage.json`, and the server and worker use it right away without a restart.
- Nimbus refuses to start a move while files are still being processed. Don't upload during a move.
