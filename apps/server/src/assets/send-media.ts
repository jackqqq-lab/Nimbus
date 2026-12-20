import type { Response } from "express";

// File turunan tidak pernah berubah untuk id yang sama, jadi aman disimpan browser.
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
