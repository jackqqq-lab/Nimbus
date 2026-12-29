"use client";

import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { rememberFolders } from "@/lib/drive-upload";

async function readEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    rememberFolders(file, entry.fullPath.split("/").slice(1, -1));
    return [file];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const files: File[] = [];
  // The browser hands over a folder's contents piece by piece until the result is empty.
  for (;;) {
    const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (entries.length === 0) return files;
    for (const child of entries) files.push(...(await readEntry(child)));
  }
}

async function readDrop(transfer: DataTransfer): Promise<File[]> {
  // Entries must be taken before the first await, because the browser empties the list after that.
  const entries = [...transfer.items].map((item) => item.webkitGetAsEntry()).filter((entry) => entry !== null);
  return (await Promise.all(entries.map(readEntry))).flat();
}

export function DropOverlay({ onFiles, hint }: { onFiles: (files: File[]) => void; hint?: string }) {
  const t = useTranslations("upload");
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event) || !event.dataTransfer) return;
      event.preventDefault();
      setDragging(false);
      void readDrop(event.dataTransfer).then(onFiles);
    };

    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [onFiles]);

  if (!dragging) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-bg/80 p-6">
      <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-accent/35 bg-surface px-12 py-10 text-center">
        <Upload className="size-12 text-accent" aria-hidden />
        <p className="text-subtitle font-semibold">{t("drop")}</p>
        <p className="text-small text-text-muted">{hint ?? t("dropHint")}</p>
      </div>
    </div>
  );
}
