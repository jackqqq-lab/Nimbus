// Bentuk data yang dipakai bersama oleh API dan web.

export type AssetKind = "photo" | "video";
export type AssetStatus = "processing" | "ready" | "failed";

export type User = { id: string; email: string };

export type AuthState = { user: User | null; needsSetup: boolean };

/** Satu hari di timeline. `day` berformat YYYY-MM-DD. */
/** `ratios`: lebar dibagi tinggi tiap foto hari itu, dalam urutan yang sama dengan isi bulannya. */
export type TimelineDay = { day: string; count: number; ratios: number[] };

export type TimelineAsset = {
  id: string;
  kind: AssetKind;
  /** Waktu setempat saat foto diambil, tanpa zona waktu. */
  takenLocal: string;
  duration: number | null;
  /** Terisi kalau foto ini Live Photo. */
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
  /** Nama tempat dari koordinat, misalnya "Bandung, Jawa Barat". */
  place: string | null;
};

export type UploadResult = { id: string; duplicate: boolean };

export type ProcessingStatus = { processing: number; failed: number };

export type LibraryAction = "favorite" | "unfavorite" | "archive" | "unarchive" | "trash" | "restore" | "purge";

export type Album = { id: string; name: string; count: number; coverId: string | null };

/** `faceId` adalah wajah yang dipakai sebagai gambarnya. */
export type Person = { id: string; name: string | null; count: number; faceId: string };

export type AnalysisStatus = { installed: boolean; total: number; done: number };

export type Memory = { date: string; count: number; coverId: string };

export type MapPoint = { id: string; latitude: number; longitude: number };

export type Storage = {
  photos: number;
  videos: number;
  drive: number;
  trash: number;
  diskFree: number;
  diskTotal: number;
  /** Drive tempat data disimpan, mis. "E:\\". */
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
  /** DATA_DIR dari .env, tempat folder impor, model AI, dan data akun. Tidak ikut dipindah. */
  base: string;
  /** Folder induk foto asli, thumbnail, Drive, dan cadangan. */
  path: string;
  used: number;
  free: number;
  total: number;
  leftover: { paths: string[]; size: number } | null;
  job: StorageJob | null;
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
