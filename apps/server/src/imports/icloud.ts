import { execFile, spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { promisify } from "node:util";
import type { IcloudSettings, IcloudState } from "@nimbus/shared";
import { eq } from "drizzle-orm";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { settings } from "../db/schema.js";

const KEY = "icloud";

export async function readIcloudSettings(): Promise<IcloudSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY));
  return (row?.value as IcloudSettings | undefined) ?? { username: "", enabled: false };
}

export async function saveIcloudSettings(value: IcloudSettings): Promise<void> {
  await db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

const account = (username: string) => [
  "--username",
  username,
  "--cookie-directory",
  config.icloudSecretsDir,
  "--password-provider",
  "keyring",
];

export async function icloudState(): Promise<IcloudState> {
  const saved = await readIcloudSettings();
  const installed = await promisify(execFile)(config.icloudpd, ["--version"], {
    windowsHide: true,
    timeout: 30_000,
  }).then(
    () => true,
    () => false,
  );
  const quote = (argument: string) => (/^[\w@.+-]+$/.test(argument) ? argument : `'${argument.replaceAll("'", "''")}'`);
  // The password is typed in the terminal and stored by Windows Credential Manager, not Nimbus.
  const login = [...account(saved.username), "--password-provider", "console", "--auth-only"];
  return {
    ...saved,
    installed,
    loginCommand: saved.username ? `& ${[config.icloudpd, ...login].map(quote).join(" ")}` : null,
    watchFolder: config.watchDir,
  };
}

/** Only copies from iCloud. The option that deletes from iCloud is deliberately never used. */
export async function downloadFromIcloud(username: string, signal: AbortSignal): Promise<void> {
  await mkdir(config.icloudDir, { recursive: true });
  await mkdir(config.icloudSecretsDir, { recursive: true });
  const child = spawn(
    config.icloudpd,
    [
      ...account(username),
      "--directory",
      config.icloudDir,
      "--size",
      "original",
      "--no-progress-bar",
      "--log-level",
      "info",
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );

  // icloudpd.exe starts a second process inside it, so both must be stopped.
  const stop = () => {
    if (child.pid) execFile("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true }, () => {});
  };
  if (signal.aborted) stop();
  signal.addEventListener("abort", stop, { once: true });

  let tail = "";
  const collect = (chunk: Buffer) => {
    tail = (tail + chunk.toString()).slice(-4000);
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);

  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", (error: NodeJS.ErrnoException) =>
      reject(error.code === "ENOENT" ? new ImportError("icloudpd isn't installed on this laptop.") : error),
    );
    child.on("close", resolve);
  }).finally(() => signal.removeEventListener("abort", stop));
  signal.throwIfAborted();
  if (code === 0) return;
  console.error("icloudpd stopped:", tail);
  throw new ImportError(
    /two-?(factor|step)|authenticat|password|2fa|EOF/i.test(tail)
      ? "You need to sign in to iCloud again. Run the sign-in command on the Import page."
      : "icloudpd stopped before it finished. The details are in the Nimbus terminal.",
  );
}

/** The message is safe to show to the user. */
export class ImportError extends Error {}
