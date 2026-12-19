export type MediaFile = {
  path: string;
  kind: "photo" | "video";
  contentId: string | null;
};

export type LivePhoto = {
  photo: MediaFile;
  video: MediaFile;
};

export type PairResult = {
  pairs: LivePhoto[];
  unpaired: MediaFile[];
};

export function pairByContentId(files: MediaFile[]): PairResult {
  const videoById = new Map<string, MediaFile>();
  for (const file of files) {
    if (file.kind === "video" && file.contentId !== null) {
      videoById.set(file.contentId, file);
    }
  }

  const pairs: LivePhoto[] = [];
  const paired = new Set<MediaFile>();
  for (const file of files) {
    if (file.kind !== "photo" || file.contentId === null) continue;

    const video = videoById.get(file.contentId);
    if (video) {
      pairs.push({ photo: file, video });
      paired.add(file);
      paired.add(video);
    }
  }

  const unpaired = files.filter((file) => !paired.has(file));
  return { pairs, unpaired };
}
