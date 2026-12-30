import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type {
  BackupState,
  Album,
  AnalysisStatus,
  AssetDetail,
  AuthState,
  DriveFolder,
  DriveNode,
  IcloudState,
  ImportRun,
  MapPoint,
  Person,
  PersonSuggestion,
  Memory,
  ProcessingStatus,
  SharedLink,
  Storage,
  StorageJob,
  StorageLocation,
  TimelineAsset,
  TimelineDay,
} from "@nimbus/shared";
import { api } from "./api";

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: () => api<AuthState>("/auth/me") });

/** `filter` is the same query string for the timeline, albums, trash, and search. */
export const daysQuery = (filter: string) =>
  queryOptions({
    queryKey: ["timeline", "days", filter],
    queryFn: () => api<TimelineDay[]>(`/timeline/days?${filter}`),
  });

export const monthQuery = (filter: string, month: string) =>
  queryOptions({
    queryKey: ["timeline", "month", filter, month],
    queryFn: () => api<TimelineAsset[]>(`/timeline/months/${month}?${filter}`),
  });

export const albumsQuery = queryOptions({ queryKey: ["timeline", "albums"], queryFn: () => api<Album[]>("/albums") });

export const peopleQuery = queryOptions({ queryKey: ["timeline", "people"], queryFn: () => api<Person[]>("/people") });

export const healthQuery = queryOptions({
  queryKey: ["health"],
  queryFn: () => api<{ worker: boolean }>("/health"),
  refetchInterval: 15_000,
});

export const suggestionsQuery = queryOptions({
  queryKey: ["people", "suggestions"],
  queryFn: () => api<PersonSuggestion[]>("/people/suggestions"),
});

export const analysisQuery = queryOptions({
  queryKey: ["analysis"],
  queryFn: () => api<AnalysisStatus>("/people/status"),
  refetchInterval: ({ state: { data } }) => (data?.installing || (data?.installed && data.done < data.total) ? 3000 : 30_000),
});

export const memoriesQuery = (today: string) =>
  queryOptions({
    queryKey: ["timeline", "memories", today],
    queryFn: () => api<Memory[]>(`/library/memories?today=${today}`),
  });

export const mapQuery = queryOptions({ queryKey: ["timeline", "map"], queryFn: () => api<MapPoint[]>("/library/map") });

export const camerasQuery = queryOptions({
  queryKey: ["timeline", "cameras"],
  queryFn: () => api<string[]>("/library/cameras"),
});

export const backupQuery = queryOptions({
  queryKey: ["backup"],
  queryFn: () => api<BackupState>("/backup"),
  refetchInterval: (query) => (query.state.data?.status.running || query.state.data?.settings.requestedAt ? 2000 : 30_000),
});

export const storageLocationQuery = queryOptions({
  queryKey: ["storage", "location"],
  queryFn: () => api<StorageLocation>("/storage"),
});

export const storageJobQuery = queryOptions({
  queryKey: ["storage", "job"],
  queryFn: () => api<StorageJob | { phase: "idle" }>("/storage/job"),
  refetchInterval: (query) => (query.state.data?.phase === "copying" ? 1000 : 10_000),
});

export const storageQuery = queryOptions({
  queryKey: ["timeline", "storage"],
  queryFn: () => api<Storage>("/library/storage"),
});

export const icloudQuery = queryOptions({ queryKey: ["icloud"], queryFn: () => api<IcloudState>("/imports/icloud") });

const isActive = (run: ImportRun) => run.status === "queued" || run.status === "running";

export const importsQuery = queryOptions({
  queryKey: ["imports"],
  queryFn: () => api<ImportRun[]>("/imports"),
  refetchInterval: (query) => (query.state.data?.some(isActive) ? 1500 : 15_000),
});

export const driveFolderQuery = (id: string | null) =>
  queryOptions({ queryKey: ["drive", "folder", id], queryFn: () => api<DriveFolder>(`/drive/folder?id=${id ?? ""}`) });

export const driveTrashQuery = queryOptions({
  queryKey: ["drive", "trash"],
  queryFn: () => api<DriveNode[]>("/drive/trash"),
});

export const sharesQuery = queryOptions({ queryKey: ["shares"], queryFn: () => api<SharedLink[]>("/shares") });

export const detailQuery = (id: string) =>
  queryOptions({ queryKey: ["asset", id], queryFn: () => api<AssetDetail>(`/assets/${id}`) });

export const liveCandidatesQuery = (id: string) =>
  queryOptions({
    queryKey: ["timeline", "live-candidates", id],
    queryFn: () => api<TimelineAsset[]>(`/assets/${id}/live-candidates`),
  });

export const statusQuery = queryOptions({
  queryKey: ["status"],
  queryFn: () => api<ProcessingStatus>("/assets/status"),
  refetchInterval: (query) => (query.state.data?.processing ? 1500 : 30_000),
});

export const refreshTimeline = (client: QueryClient) => client.invalidateQueries({ queryKey: ["timeline"] });
