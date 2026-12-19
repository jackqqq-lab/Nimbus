import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { AssetDetail, AuthState, ProcessingStatus, TimelineAsset, TimelineDay } from "@nimbus/shared";
import { api } from "./api";

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: () => api<AuthState>("/auth/me") });

export const daysQuery = queryOptions({
  queryKey: ["timeline", "days"],
  queryFn: () => api<TimelineDay[]>("/timeline/days"),
});

export const monthQuery = (month: string) =>
  queryOptions({
    queryKey: ["timeline", "month", month],
    queryFn: () => api<TimelineAsset[]>(`/timeline/months/${month}`),
  });

export const detailQuery = (id: string) =>
  queryOptions({ queryKey: ["asset", id], queryFn: () => api<AssetDetail>(`/assets/${id}`) });

export const statusQuery = queryOptions({
  queryKey: ["status"],
  queryFn: () => api<ProcessingStatus>("/assets/status"),
  refetchInterval: (query) => (query.state.data?.processing ? 1500 : false),
});

export const refreshTimeline = (client: QueryClient) => client.invalidateQueries({ queryKey: ["timeline"] });
