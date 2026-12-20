import type { ComponentProps } from "react";
import { LiveIcon } from "./live-icon";

type Props = ComponentProps<"button"> & { off?: boolean };

/** Area sentuhnya 44 px, lebih besar dari pil yang terlihat. */
export function LiveBadge({ off = false, className = "", ...props }: Props) {
  return (
    <button type="button" className={`flex min-h-11 min-w-11 items-start ${className}`} {...props}>
      <span className="flex items-center gap-1 rounded-pill bg-badge px-2 py-0.5 text-caption font-bold text-on-dark">
        <LiveIcon off={off} className={`size-4 ${off ? "" : "text-live"}`} />
        LIVE
      </span>
    </button>
  );
}
