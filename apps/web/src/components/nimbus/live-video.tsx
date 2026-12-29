import { useEffect, useRef, useState } from "react";
import { assetUrl } from "@/lib/api";

type Props = {
  videoId: string;
  fit: "cover" | "contain";
  onEnded: () => void;
  onProgress?: (fraction: number) => void;
};

/** The Live Photo video, muted, over its photo. Only becomes visible once it has actually started playing. */
export function LiveVideo({ videoId, fit, onEnded, onProgress }: Props) {
  const [visible, setVisible] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.src = assetUrl(videoId, "video");
    element.play().catch(() => {});
    return () => {
      element.pause();
      element.removeAttribute("src");
      element.load();
    };
  }, [videoId]);
  return (
    <video
      ref={video}
      muted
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
