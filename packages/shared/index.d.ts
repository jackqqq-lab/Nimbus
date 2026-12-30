// Data shapes shared by the API and the web app.

export type AssetKind = "photo" | "video";
export type AssetStatus = "processing" | "ready" | "failed";

export type User = { id: string; email: string };

export type AuthState = { user: User | null; needsSetup: boolean };

/** One day in the timeline. `day` is formatted YYYY-MM-DD. */
/** `ratios`: the width divided by the height of each photo that day, in the same order as the month's contents. */
export type TimelineDay = { day: string; count: number; ratios: number[] };

export type TimelineAsset = {
  id: string;
  kind: AssetKind;
  /** Local time when the photo was taken, without a time zone. */
  takenLocal: string;
  duration: number | null;
  /** Set if this photo is a Live Photo. */
  liveVideoId: string | null;
  isFavorite: boolean;
  isArchived: boolean;
  isDeleted: boolean;
};

export type AssetDetail = TimelineAsset & {
  originalName: string;
  size: number;
  width: number | null;
  height: number | null;
  make: string | null;
  model: string | null;
  lens: string | null;
  iso: number | null;
  aperture: number | null;
  exposure: number | null;
  focalLength: number | null;
  latitude: number | null;
  longitude: number | null;
  /** The place name from the coordinates, for example "Bandung, Jawa Barat". */
  place: string | null;
};

export type UploadResult = { id: string; duplicate: boolean };

export type ProcessingStatus = {
  processing: number;
  failed: number;
  /** Failed files that came from the watch folder: they were removed there, so Nimbus holds the only copy. */
  failedOnlyCopy: number;
};

export type LibraryAction = "favorite" | "unfavorite" | "archive" | "unarchive" | "trash" | "restore" | "purge";

export type Album = { id: string; name: string; count: number; coverId: string | null };

/** `faceId` is the face used as its picture. */
export type Person = { id: string; name: string | null; count: number; faceId: string };

export type AnalysisStatus = {
  installed: boolean;
  /** The models are being downloaded. */
  installing: boolean;
  installFailed: boolean;
  total: number;
  done: number;
};

/** A new group of faces that may be a person who already has a name. */
export type PersonSuggestion = { id: string; personId: string; candidateId: string; name: string; faceId: string };

export type Memory = { date: string; count: number; coverId: string };

export type MapPoint = { id: string; latitude: number; longitude: number };

export type Storage = {
  photos: number;
  videos: number;
  drive: number;
  trash: number;
  diskFree: number;
  diskTotal: number;
  /** The drive where the data is stored, e.g. "E:\\". */
  diskName: string;
};

export type StorageJob = {
  target: string;
  phase: "copying" | "done" | "failed";
  copied: number;
  total: number;
  error: string | null;
};
export type StorageLocation = {
  /** DATA_DIR from .env, where the import folders, AI models, and account data live. It isn't moved. */
  base: string;
  /** The parent folder of the original photos, thumbnails, Drive, and backups. */
  path: string;
  used: number;
  free: number;
  total: number;
  leftover: { paths: string[]; size: number } | null;
  job: StorageJob | null;
};

export type BackupSchedule = "off" | "daily" | "weekly";
export type BackupSettings = {
  /** The folder on another drive. Null while the owner hasn't chosen one: backups are optional. */
  path: string | null;
  schedule: BackupSchedule;
  /** Set by "Back up now"; the worker starts a backup when it is newer than the last one. */
  requestedAt: string | null;
  /** The requested run also reads every file already in the backup and compares it with the original. */
  verify: boolean;
};
export type BackupStatus = {
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  ok: boolean | null;
  error: string | null;
  /** Files and bytes in the backup after the last run, and how many of them were copied in that run. */
  files: number;
  bytes: number;
  copied: number;
  failed: number;
  /** The last run checked every file already in the backup, and how many of those were wrong and copied again. */
  verified: boolean;
  repaired: number;
  progress: { done: number; total: number } | null;
};
export type BackupState = {
  settings: BackupSettings;
  status: BackupStatus;
  disk: { free: number; total: number } | null;
};

export type ImportSource = "icloud" | "folder";
export type ImportStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export type ImportRun = {
  id: string;
  source: ImportSource;
  path: string | null;
  status: ImportStatus;
  created: number;
  duplicates: number;
  failed: number;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
};

export type IcloudSettings = { username: string; enabled: boolean };
export type IcloudState = IcloudSettings & { installed: boolean; loginCommand: string | null; watchFolder: string };

export type DriveNode = {
  id: string;
  parentId: string | null;
  name: string;
  isFolder: boolean;
  size: number;
  updatedAt: string;
  deletedAt: string | null;
  shared: boolean;
};

export type DriveFolder = { trail: { id: string; name: string }[]; nodes: DriveNode[] };

export type SharedLink = {
  id: string;
  url: string;
  name: string;
  kind: "album" | "file" | "folder";
  hasPassword: boolean;
  allowDownload: boolean;
  expiresAt: string;
};
