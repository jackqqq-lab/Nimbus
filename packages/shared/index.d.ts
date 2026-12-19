// Bentuk data yang dipakai bersama oleh API dan web.

export type AssetKind = "photo" | "video";
export type AssetStatus = "processing" | "ready" | "failed";

export type User = { id: string; email: string };

export type AuthState = { user: User | null; needsSetup: boolean };

/** Satu hari di timeline. `day` berformat YYYY-MM-DD. */
export type TimelineDay = { day: string; count: number };

export type TimelineAsset = {
  id: string;
  kind: AssetKind;
  /** Waktu setempat saat foto diambil, tanpa zona waktu. */
  takenLocal: string;
  duration: number | null;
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
};

export type UploadResult = { id: string; duplicate: boolean };

export type ProcessingStatus = { processing: number; failed: number };
