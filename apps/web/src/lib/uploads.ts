import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { UploadResult } from "@nimbus/shared";
import { sendToDrive } from "./drive-upload";
import { statusQuery } from "./queries";

const EXTENSIONS = [
  ".heic",
  ".heif",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".avif",
  ".tif",
  ".tiff",
  ".mov",
  ".mp4",
  ".m4v",
];
export const ACCEPTED_TYPES = EXTENSIONS.join(",");

const PARALLEL = 3;

type Batch = {
  totalBytes: number;
  sentBytes: number;
  total: number;
  created: number;
  duplicates: number;
  skipped: number;
  failed: Job[];
};

type Send = (file: File, onProgress: (sent: number) => void) => Promise<{ duplicate: boolean }>;
type Job = { file: File; send: Send };

const EMPTY: Batch = { totalBytes: 0, sentBytes: 0, total: 0, created: 0, duplicates: 0, skipped: 0, failed: [] };

const finishedCount = (batch: Batch) => batch.created + batch.duplicates + batch.failed.length;

// fetch belum bisa melaporkan progres upload, jadi di sini memakai XMLHttpRequest.
function sendPhoto(file: File, onProgress: (sent: number) => void): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/assets");
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    request.setRequestHeader("X-Last-Modified", String(file.lastModified));
    request.upload.onprogress = (event) => onProgress(event.loaded);
    request.onload = () => {
      if (request.status === 201) resolve(JSON.parse(request.responseText));
      else reject(new Error(`Upload ${request.status}`));
    };
    request.onerror = () => reject(new Error("Koneksi terputus"));
    request.send(file);
  });
}

const isPhoto = (file: File) => EXTENSIONS.some((extension) => file.name.toLowerCase().endsWith(extension));

export function useUploads() {
  const client = useQueryClient();
  const queue = useRef<Job[]>([]);
  const running = useRef(0);
  const [batch, setBatch] = useState<Batch>(EMPTY);
  const active = finishedCount(batch) < batch.total;

  const work = useCallback(async () => {
    running.current++;
    for (let job = queue.current.shift(); job; job = queue.current.shift()) {
      const current = job;
      let reported = 0;
      const report = (sent: number) => {
        const change = sent - reported;
        reported = sent;
        setBatch((b) => ({ ...b, sentBytes: b.sentBytes + change }));
      };
      try {
        const { duplicate } = await current.send(current.file, report);
        setBatch((b) => (duplicate ? { ...b, duplicates: b.duplicates + 1 } : { ...b, created: b.created + 1 }));
        if (!duplicate)
          client.invalidateQueries({ queryKey: current.send === sendPhoto ? statusQuery.queryKey : ["drive"] });
      } catch {
        setBatch((b) => ({ ...b, failed: [...b.failed, current] }));
      }
      report(current.file.size);
    }
    running.current--;
  }, [client]);

  const enqueue = useCallback(
    (accepted: Job[], skipped: number) => {
      if (accepted.length + skipped === 0) return;

      const bytes = accepted.reduce((sum, job) => sum + job.file.size, 0);
      setBatch((previous) => {
        const base = finishedCount(previous) < previous.total ? previous : EMPTY;
        return {
          ...base,
          total: base.total + accepted.length,
          totalBytes: base.totalBytes + bytes,
          skipped: base.skipped + skipped,
        };
      });
      queue.current.push(...accepted);
      for (let n = running.current; n < Math.min(PARALLEL, queue.current.length + running.current); n++) void work();
    },
    [work],
  );
  const add = useCallback(
    (files: File[]) => {
      const photos = files.filter(isPhoto);
      enqueue(
        photos.map((file) => ({ file, send: sendPhoto })),
        files.length - photos.length,
      );
    },
    [enqueue],
  );
  const addToDrive = useCallback(
    (files: File[], parentId: string | null) =>
      enqueue(
        files.map((file) => ({ file, send: sendToDrive(parentId) })),
        0,
      ),
    [enqueue],
  );

  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);

  return {
    batch,
    active,
    visible: batch.total > 0 || batch.skipped > 0,
    finished: finishedCount(batch),
    add,
    addToDrive,
    retry: () => enqueue(batch.failed, 0),
    dismiss: () => setBatch(EMPTY),
  };
}

export type Uploads = ReturnType<typeof useUploads>;
