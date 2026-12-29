import { api, ApiError, postJson } from "./api";

const CHUNK = 8 * 1024 * 1024;
const MAX_RETRIES = 5;

const folders = new WeakMap<File, string[]>();
export const rememberFolders = (file: File, path: string[]) => folders.set(file, path);
const foldersOf = (file: File) => folders.get(file) ?? file.webkitRelativePath.split("/").slice(0, -1);

/**
 * Sends a file in chunks. If the connection drops or the page is closed, the same file
 * resumes from the last position instead of starting over.
 */
export const sendToDrive =
  (parentId: string | null) =>
  async (file: File, onProgress: (sent: number) => void): Promise<{ duplicate: boolean }> => {
    const path = foldersOf(file);
    const key = `nimbus:upload:${[parentId, ...path, file.name, file.size, file.lastModified].join("/")}`;

    let id = localStorage.getItem(key);
    let offset = 0;
    if (id) {
      try {
        offset = (await api<{ offset: number }>(`/drive/uploads/${id}`)).offset;
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
        id = null;
      }
    }
    if (!id) {
      const started = await postJson<{ id: string; done: boolean }>("/drive/uploads", {
        parentId,
        folders: path,
        name: file.name,
        size: file.size,
      });
      if (started.done) return { duplicate: false };
      id = started.id;
      localStorage.setItem(key, id);
    }

    for (let failures = 0; offset < file.size;) {
      onProgress(offset);
      try {
        const result = await api<{ offset: number }>(`/drive/uploads/${id}?offset=${offset}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/octet-stream" },
          body: file.slice(offset, offset + CHUNK),
        });
        offset = result.offset;
        failures = 0;
      } catch (error) {
        if (++failures > MAX_RETRIES) throw error;
        await new Promise((resolve) => setTimeout(resolve, 1000 * failures));
        // The server may already have received part of the last chunk.
        offset = await api<{ offset: number }>(`/drive/uploads/${id}`).then(
          (state) => state.offset,
          (cause) => {
            if (!(cause instanceof ApiError && cause.status === 404)) return offset;
            localStorage.removeItem(key);
            throw cause;
          },
        );
      }
    }
    localStorage.removeItem(key);
    return { duplicate: false };
  };
