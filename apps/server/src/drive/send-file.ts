import type { Response } from "express";
import { inlineType } from "./drive.js";

export function sendDriveFile(response: Response, path: string, name: string, download: boolean): void {
  const type = download ? null : inlineType(name);
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (type) response.type(type);
  else response.attachment(name).type("application/octet-stream");
  response.sendFile(path, { dotfiles: "allow", headers: { "Cache-Control": "private, no-cache" } }, (error) => {
    if (error && !response.headersSent) response.status(404).end();
  });
}
