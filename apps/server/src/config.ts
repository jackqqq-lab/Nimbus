import { join, resolve } from "node:path";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} belum diisi di file .env`);
  return value;
}

const dataDir = resolve(required("DATA_DIR"));

export const config = {
  port: 3000,
  webPort: 3001,
  inboxDir: join(dataDir, "inbox", "manual"),
  libraryDir: join(dataDir, "library"),
  thumbsDir: join(dataDir, "thumbs"),
  encodedVideoDir: join(dataDir, "encoded-video"),
};
