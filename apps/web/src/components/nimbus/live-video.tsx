import { useState } from "react";
import { assetUrl } from "@/lib/api";

type Props = {
  videoId: string;
  fit: "cover" | "contain";
  onEnded: () => void;
  onProgress?: (fraction: number) => void;
};

/** Video Live Photo tanpa suara di atas fotonya. Baru terlihat setelah benar-benar mulai main. */
export function LiveVideo({ videoId, fit, onEnded, onProgress }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <video
      src={assetUrl(videoId, "video")}
      muted
      autoPlay
      playsInline
      aria-hidden="true"
      onPlaying={() => setVisible(true)}
      onEnded={onEnded}
      onError={onEnded}
      onTimeUpdate={({ currentTarget: video }) => onProgress?.(video.duration ? video.currentTime / video.duration : 0)}
      className={`pointer-events-none absolute inset-0 size-full transition-opacity ease-linear ${
        fit === "cover" ? "object-cover" : "object-contain"
      } ${visible ? "opacity-100" : "opacity-0"}`}
    />
  );
}
