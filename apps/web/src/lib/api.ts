export class ApiError extends Error {
  constructor(
    readonly status: number,
    /** The message from the server, if any. */
    readonly detail?: string,
  ) {
    super(`API ${status}`);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, init);
  const text = await response.text();
  if (!response.ok) {
    const message = (() => {
      try {
        return (JSON.parse(text) as { message?: unknown }).message;
      } catch {
        return undefined;
      }
    })();
    throw new ApiError(response.status, typeof message === "string" ? message : undefined);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

export function sendJson<T>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  return api<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export const postJson = <T>(path: string, body: unknown) => sendJson<T>("POST", path, body);

/** Through a plain form, so the browser writes the ZIP straight to disk without holding it in memory. */
export function downloadZip(ids: string[]): void {
  const form = document.createElement("form");
  form.method = "post";
  form.action = "/api/library/zip";
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "ids";
  input.value = ids.join(",");
  form.append(input);
  document.body.append(form);
  form.submit();
  form.remove();
}

export const assetUrl = (id: string, file: "thumbnail" | "preview" | "video" | "original" | "compatible" | "live-pair") =>
  // `v` busts the old cache: thumbnails used to be square and were cached indefinitely.
  `/api/assets/${id}/${file}${file === "thumbnail" ? "?v=2" : ""}`;
