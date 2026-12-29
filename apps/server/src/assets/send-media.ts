import type { Response } from "express";

// A derived file never changes for the same id, so it is safe for the browser to cache.
const CACHE_FOREVER = "private, max-age=31536000, immutable";

export function sendMedia(response: Response, path: string, contentType: string): void {
  response.sendFile(
    path,
    {
      dotfiles: "allow",
      cacheControl: false,
      headers: { "Content-Type": contentType, "Cache-Control": CACHE_FOREVER },
    },
    (error) => {
      if (!error || response.headersSent) return;
      response.removeHeader("Cache-Control");
      response.status(404).end();
    },
  );
}
