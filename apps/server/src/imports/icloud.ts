import { execFile, execFileSync, spawn } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join, parse } from "node:path";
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

/** Options that delete or change photos in the real iCloud account. Nimbus must never pass them (see icloud.test.ts). */
export const FORBIDDEN_ICLOUDPD_OPTIONS = ["--delete-after-download", "--keep-icloud-recent-days"];

/** Only copies from iCloud. */
export const downloadArguments = (username: string) => [
  ...account(username),
  "--directory",
  config.icloudDir,
  "--size",
  "original",
  "--no-progress-bar",
  "--log-level",
  "info",
];

const pidFile = join(config.dataDir, "icloudpd.pid");
const running = new Set<number>();

/** icloudpd.exe starts a second process inside it, so the whole tree must be stopped. */
const killTree = (pid: number) => {
  try {
    execFileSync("taskkill", ["/pid", String(pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
  } catch {
    // Already gone.
  }
};

/** Stops every icloudpd this worker started. Synchronous, so it also works inside the "exit" event. */
export function stopIcloudpd(): void {
  for (const pid of running) killTree(pid);
  running.clear();
  rmSync(pidFile, { force: true });
}

/**
 * After a hard kill the worker can't clean up, so the pid it left behind is checked on the next start. The process is
 * only stopped when it still has icloudpd's name, because Windows reuses pids.
 */
export function stopLeftoverIcloudpd(imageName = parse(config.icloudpd).name): boolean {
  let pid: number;
  try {
    pid = Number(readFileSync(pidFile, "utf8"));
  } catch {
    return false;
  }
  rmSync(pidFile, { force: true });
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    const listed = execFileSync("tasklist", ["/fi", `PID eq ${pid}`, "/fo", "csv", "/nh"], { windowsHide: true, encoding: "utf8" });
    if (!listed.toLowerCase().includes(`"${imageName.toLowerCase()}`)) return false;
  } catch {
    return false;
  }
  killTree(pid);
  return true;
}

/** Remembers a child so it is stopped with the worker, even if the worker dies in the middle of an import. */
export function trackIcloudpd(pid: number): () => void {
  running.add(pid);
  writeFileSync(pidFile, String(pid));
  return () => {
    running.delete(pid);
    if (running.size === 0) rmSync(pidFile, { force: true });
  };
}

export async function downloadFromIcloud(username: string, signal: AbortSignal): Promise<void> {
  await mkdir(config.icloudDir, { recursive: true });
  await mkdir(config.icloudSecretsDir, { recursive: true });
  const child = spawn(config.icloudpd, downloadArguments(username), {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const untrack = child.pid ? trackIcloudpd(child.pid) : () => {};

  const stop = () => {
    if (child.pid) killTree(child.pid);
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
  }).finally(() => {
    signal.removeEventListener("abort", stop);
    untrack();
  });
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
