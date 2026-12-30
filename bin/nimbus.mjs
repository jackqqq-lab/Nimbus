#!/usr/bin/env node
// Nimbus CLI: start, stop, and install autostart on Windows. No dependencies.
import { execFileSync, execSync, spawn, spawnSync } from "node:child_process";
import { closeSync, createReadStream, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, watchFile, writeFileSync } from "node:fs";
import net from "node:net";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STATE = join(ROOT, ".nimbus");
const LOGS = join(STATE, "logs");
const PIDS = join(STATE, "pids.json");
const TASK = "Nimbus";
const win = process.platform === "win32";

const paint = (code) => (text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);
const green = paint(32), red = paint(31), yellow = paint(33), dim = paint(2), bold = paint(1), cyan = paint(36);
const out = (...lines) => console.log(...lines);
const strip = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");
const banner = () => out(`\n  ${cyan("●")} ${bold("nimbus")}  ${dim("personal photo library")}\n`);

/** A titled box. Its width follows the longest row. */
function box(title, rows) {
  const width = Math.max(strip(title).length + 2, ...rows.map((row) => strip(row).length));
  out(`  ${dim("╭─")} ${bold(title)} ${dim("─".repeat(width - strip(title).length - 1) + "╮")}`);
  for (const row of rows) out(`  ${dim("│")} ${row}${" ".repeat(width - strip(row).length)} ${dim("│")}`);
  out(`  ${dim("╰" + "─".repeat(width + 2) + "╯")}`);
}

/** A one-line spinner while `task` runs. Outside a terminal it just runs the task. */
async function spin(label, task) {
  if (!process.stdout.isTTY) return task();
  const frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
  let frame = 0;
  const timer = setInterval(() => process.stdout.write(`\r  ${cyan(frames[frame++ % frames.length])} ${label}`), 80);
  try {
    return await task();
  } finally {
    clearInterval(timer);
    process.stdout.write("\r\x1b[K");
  }
}

/** A simple .env reader: KEY=VALUE, quotes allowed. Existing environment variables win. */
function loadEnv() {
  const env = {};
  const file = join(ROOT, ".env");
  if (existsSync(file))
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
      if (!match || line.trim().startsWith("#")) continue;
      env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
    }
  return { ...env, ...process.env };
}

const env = loadEnv();
const port = (name, fallback) => Number(env[name]) || fallback;
const PORTS = { api: port("PORT", 3000), web: port("WEB_PORT", 3001), share: port("SHARE_PORT", 3100) };

const SERVER = join(ROOT, "apps", "server");
const nodeArgs = (file) => ["--env-file=../../.env", file];
const SERVICES = [
  { name: "api", port: PORTS.api, cwd: SERVER, args: () => nodeArgs("dist/main.js") },
  { name: "worker", cwd: SERVER, args: () => nodeArgs("dist/worker/main.js") },
  { name: "share", port: PORTS.share, cwd: SERVER, args: () => nodeArgs("dist/share/main.js") },
  {
    name: "web",
    port: PORTS.web,
    cwd: join(ROOT, "apps", "web"),
    args: () => [createRequire(join(ROOT, "apps", "web", "package.json")).resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(PORTS.web)],
  },
];

const readPids = () => (existsSync(PIDS) ? JSON.parse(readFileSync(PIDS, "utf8")) : {});
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const portOpen = (host, portNumber, timeout = 800) =>
  new Promise((done) => {
    const socket = net.connect({ host, port: portNumber, timeout });
    socket.once("connect", () => (socket.destroy(), done(true)));
    socket.once("timeout", () => (socket.destroy(), done(false)));
    socket.once("error", () => done(false));
  });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const url = `http://localhost:${PORTS.api}`;

async function waitFor(check, seconds) {
  for (let i = 0; i < seconds; i++) {
    if (await check()) return true;
    await sleep(1000);
  }
  return false;
}

function built() {
  return existsSync(join(SERVER, "dist", "main.js")) && existsSync(join(ROOT, "apps", "web", ".next", "BUILD_ID"));
}

/** Brings the database up to date with this version of the code. Returns true when it worked. */
function migrate({ quiet = false } = {}) {
  const script = join(SERVER, "dist", "db", "setup.js");
  if (!existsSync(script)) return fail("The app isn't built yet. Run `nimbus setup` first."), false;
  const result = spawnSync(process.execPath, [`--env-file=${join(ROOT, ".env")}`, script], { cwd: SERVER, env, stdio: quiet ? ["ignore", "ignore", "inherit"] : "inherit" });
  return result.status === 0;
}

async function start({ quiet = false } = {}) {
  const say = quiet ? () => {} : out;
  const wait = (label, check, seconds) => (quiet ? waitFor(check, seconds) : spin(label, () => waitFor(check, seconds)));
  const pids = readPids();
  const running = SERVICES.filter((service) => pids[service.name] && alive(pids[service.name]));
  if (running.length === SERVICES.length) return say(green("Nimbus is already running."), dim(url));
  if (!existsSync(join(ROOT, ".env"))) return fail("The .env file is missing. Copy .env.example to .env, fill in the PostgreSQL password, then run: nimbus setup");
  if (!built()) return fail("Nimbus hasn't been built yet. Run: nimbus setup");

  const host = env.PGHOST || "127.0.0.1";
  const pgPort = Number(env.PGPORT) || 5432;
  if (!(await portOpen(host, pgPort))) {
    if (!(await wait(`Waiting for PostgreSQL at ${host}:${pgPort}`, () => portOpen(host, pgPort), 90))) return fail(`PostgreSQL isn't answering at ${host}:${pgPort}. Start its service first.`);
  }

  // A new version may need new tables or columns. Starting the services on an old database would break them halfway.
  say(dim("  Updating the database..."));
  if (!migrate({ quiet })) return fail("The database couldn't be updated, so Nimbus was not started. Read the message above, fix it, then run: nimbus start");

  mkdirSync(LOGS, { recursive: true });
  for (const service of SERVICES) {
    if (pids[service.name] && alive(pids[service.name])) continue;
    if (service.port && (await portOpen("127.0.0.1", service.port))) return fail(`Port ${service.port} (${service.name}) is already used by another program. Stop it first, or change it in .env.`);
    const logFile = join(LOGS, `${service.name}.log`);
    // Logs aren't allowed to grow without limit.
    if (existsSync(logFile) && statSync(logFile).size > 5_000_000) rmSync(logFile);
    const fd = openSync(logFile, "a");
    const child = spawn(process.execPath, service.args(), { cwd: service.cwd, env, detached: true, windowsHide: true, stdio: ["ignore", fd, fd] });
    child.unref();
    closeSync(fd);
    pids[service.name] = child.pid;
    say(`  ${green("▶")} ${service.name.padEnd(7)} ${dim(`pid ${child.pid}`)}`);
  }
  mkdirSync(STATE, { recursive: true });
  writeFileSync(PIDS, JSON.stringify(pids));

  if (await wait("Waiting for the API to be ready", () => portOpen("127.0.0.1", PORTS.api), 40)) say(`${green("✓")} Nimbus ready: ${cyan(url)}`);
  else fail("The API hasn't answered after 40 seconds. See: nimbus logs api");
}

function killTree(pid) {
  try {
    if (win) execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-pid, "SIGTERM");
  } catch {}
}

function stop({ quiet = false } = {}) {
  const pids = readPids();
  let stopped = 0;
  // Only processes started by this CLI are stopped.
  for (const service of [...SERVICES].reverse()) {
    const pid = pids[service.name];
    if (pid && alive(pid)) {
      killTree(pid);
      stopped++;
      if (!quiet) out(`${red("■")} ${service.name}`);
    }
  }
  rmSync(PIDS, { force: true });
  if (!quiet) out(stopped ? green("Nimbus stopped.") : dim("Nothing is running."));
}

async function snapshot() {
  const pids = readPids();
  return Promise.all(
    SERVICES.map(async (service) => {
      const pid = pids[service.name];
      return {
        service,
        pid,
        up: Boolean(pid && alive(pid)),
        listening: service.port ? await portOpen("127.0.0.1", service.port) : undefined,
      };
    }),
  );
}

function showStatus(rows) {
  const lines = rows.map(({ service, pid, up, listening }) => {
    const dot = up ? green("●") : listening ? yellow("●") : red("○");
    const state = up ? green("running") : listening ? yellow("running outside the CLI") : dim("stopped");
    return `${dot} ${service.name.padEnd(7)} ${state}${" ".repeat(Math.max(0, 20 - strip(state).length))}${dim(service.port ? `:${service.port}` : "")}${up ? dim(`  pid ${pid}`) : ""}`;
  });
  lines.push("", `${autostartInstalled() ? green("●") : dim("○")} autostart ${autostartInstalled() ? green("on") : dim("stopped")}`);
  if (rows.every((row) => row.up)) lines.push(`${cyan("↗")} ${cyan(url)}`);
  box("Services", lines);
}

async function status() {
  banner();
  showStatus(await snapshot());
}

function logs(name, follow) {
  const service = SERVICES.find((item) => item.name === name);
  if (!service) return fail(`Choose one of: ${SERVICES.map((item) => item.name).join(", ")}`);
  const file = join(LOGS, `${name}.log`);
  if (!existsSync(file)) return fail(`There is no log for ${name} yet.`);
  const tail = readFileSync(file, "utf8").split(/\r?\n/).slice(-40).join("\n");
  out(tail);
  if (!follow) return;
  let position = statSync(file).size;
  watchFile(file, { interval: 500 }, (now) => {
    if (now.size < position) position = 0;
    if (now.size > position) createReadStream(file, { start: position, end: now.size }).pipe(process.stdout, { end: false });
    position = now.size;
  });
}

function run(command) {
  execSync(command, { cwd: ROOT, stdio: "inherit" });
}

function setup() {
  stop({ quiet: true });
  run("npm install");
  run("npm run build");
  run("npm run db:setup");
  out(green("Done. Run: nimbus start"));
}

function autostartInstalled() {
  if (!win) return false;
  try {
    execFileSync("schtasks", ["/Query", "/TN", TASK], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function autostart(action) {
  if (!win) return fail("Autostart is only for Windows.");
  if (action === "status" || !action) return out(autostartInstalled() ? green("Nimbus starts automatically when you sign in to Windows.") : dim("Autostart is off. Turn it on: nimbus autostart on"));
  if (action === "off") {
    if (!autostartInstalled()) return out(dim("Already off."));
    execFileSync("schtasks", ["/Delete", "/TN", TASK, "/F"], { stdio: "ignore" });
    return out(green("Autostart turned off."));
  }
  if (action !== "on") return fail("Usage: nimbus autostart on | off | status");
  mkdirSync(STATE, { recursive: true });
  // wscript runs the CLI without a flashing console window.
  const script = join(STATE, "start-hidden.vbs");
  const cli = fileURLToPath(import.meta.url);
  writeFileSync(script, `CreateObject("WScript.Shell").Run """${process.execPath}"" ""${cli}"" start --quiet", 0, False\r\n`);
  // A 20-second delay gives PostgreSQL and the network time to be ready after sign-in.
  execSync(`schtasks /Create /TN ${TASK} /TR "wscript.exe \\"${script}\\"" /SC ONLOGON /DELAY 0000:20 /RL LIMITED /F`, { stdio: "ignore" });
  out(green("Nimbus will start automatically every time you sign in to Windows."), dim("Turn off: nimbus autostart off"));
}

function which(command) {
  try {
    execFileSync(win ? "where" : "which", [command], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function doctor() {
  banner();
  const checks = [
    ["Node.js ≥ 24.7", () => {
      const [major, minor] = process.versions.node.split(".").map(Number);
      return major > 24 || (major === 24 && minor >= 7);
    }],
    ["File .env", () => existsSync(join(ROOT, ".env"))],
    ["ffmpeg on PATH", () => which("ffmpeg")],
    ["exiftool on PATH", () => which("exiftool")],
    ["Already built (nimbus setup)", built],
    [`PostgreSQL ${env.PGHOST || "127.0.0.1"}:${env.PGPORT || 5432}`, () => portOpen(env.PGHOST || "127.0.0.1", Number(env.PGPORT) || 5432)],
    ["Data folder (DATA_DIR)", () => Boolean(env.DATA_DIR) && existsSync(env.DATA_DIR)],
  ];
  let bad = 0;
  for (const [label, test] of checks) {
    const ok = await test();
    if (!ok) bad++;
    out(`  ${ok ? green("✓") : red("✗")} ${label}`);
  }
  out(bad ? yellow(`${bad} thing(s) need fixing.`) : green("All set."));
}

function fail(message) {
  console.error(red(message));
  process.exitCode = 1;
}

function openBrowser() {
  execSync(win ? `start "" "${url}"` : `xdg-open "${url}"`, { stdio: "ignore" });
}

const COMMANDS = [
  ["start", "Start all services in the background"],
  ["stop", "Stop everything"],
  ["restart", "Stop, then start again"],
  ["status", "Show the running services"],
  ["logs <service> [-f]", "Read a log: api, worker, share, web. -f to follow"],
  ["open", "Open Nimbus in the browser"],
  ["migrate", "Update the database to this version (start does this by itself)"],
  ["setup", "Install packages, build the app, set up the database"],
  ["autostart on|off|status", "Start automatically when you sign in to Windows"],
  ["doctor", "Check Node, .env, ffmpeg, exiftool, PostgreSQL"],
  ["backup-verify [folder]", "Read every file in the backup, compare it with the original, and copy again any that are damaged"],
  ["restore <backup> --data <folder>", "Restore a backup into a NEW database and data folder (see docs/RESTORE.md)"],
  ["restore-test [folder]", "Prove a backup works: restore it into a separate database and folder, compare, then delete them"],
  ["menu", "Interactive menu (also shown when `nimbus` runs with no command)"],
  ["help", "Show this help"],
];

function help() {
  banner();
  out(`  ${bold("Usage")}  nimbus ${dim("<command>")}\n`);
  const width = Math.max(...COMMANDS.map(([name]) => name.length));
  for (const [name, text] of COMMANDS) out(`  ${cyan(name.padEnd(width))}  ${text}`);
  out(`\n  ${bold("Examples")}`);
  out(dim("  nimbus start              # start Nimbus"));
  out(dim("  nimbus logs web -f        # follow the web log"));
  out(dim("  nimbus autostart on       # start by itself at every sign-in\n"));
}

/** Runs apps/server/dist/backup/restore-test.js with the settings from .env. The live data is only read. */
function restoreTest(folder) {
  const script = join(ROOT, "apps", "server", "dist", "backup", "restore-test.js");
  if (!existsSync(script)) return fail("The app isn't built yet. Run `nimbus setup` first.");
  const result = spawnSync(process.execPath, [`--env-file=${join(ROOT, ".env")}`, script, ...(folder ? [folder] : [])], { cwd: join(ROOT, "apps", "server"), stdio: "inherit" });
  return result.status ?? 1;
}

/** Runs a script from apps/server/dist with the settings from .env. Returns its exit code. */
function runScript(relative, args = []) {
  const script = join(SERVER, "dist", ...relative.split("/"));
  if (!existsSync(script)) return fail("The app isn't built yet. Run `nimbus setup` first."), 1;
  return spawnSync(process.execPath, [`--env-file=${join(ROOT, ".env")}`, script, ...args], { cwd: SERVER, env, stdio: "inherit" }).status ?? 1;
}

/** Restores a backup into a new database and a new data folder. The live Nimbus must be stopped. */
async function restore(args) {
  const running = (await snapshot()).filter((row) => row.up).map((row) => row.service.name);
  if (running.length) return fail(`Nimbus is running (${running.join(", ")}). Run \`nimbus stop\` first.`), 1;
  return runScript("backup/restore-cli.js", args);
}

/** An up/down arrow menu. The service status is refreshed each time the menu is redrawn. */
async function menu() {
  const items = [
    ["Start", () => start()],
    ["Stop", async () => stop()],
    ["Restart", async () => (stop({ quiet: true }), await sleep(1000), start())],
    ["View the API log", async () => logs("api", false)],
    ["Open in the browser", async () => openBrowser()],
    ["Autostart: turn on or off", async () => autostart(autostartInstalled() ? "off" : "on")],
    ["Check requirements", () => doctor()],
    ["Quit", null],
  ];
  const stdin = process.stdin;
  const raw = (on) => stdin.setRawMode?.(on);
  const key = () => new Promise((done) => stdin.once("data", done));
  stdin.setEncoding("utf8");
  stdin.resume();
  raw(true);
  let index = 0;
  for (;;) {
    const rows = await snapshot();
    if (process.stdout.isTTY) process.stdout.write("\x1b[2J\x1b[H");
    banner();
    showStatus(rows);
    out();
    items.forEach(([label], position) => out(position === index ? cyan(`  ❯ ${label}`) : `    ${label}`));
    out(dim("\n  ↑↓ choose   Enter run   q quit"));
    const pressed = await key();
    if (pressed === "q" || pressed === "\x03" || pressed === "\x1b") break;
    if (pressed === "\x1b[A") index = (index + items.length - 1) % items.length;
    else if (pressed === "\x1b[B") index = (index + 1) % items.length;
    else if (pressed === "\r" || pressed === "\n") {
      const run = items[index][1];
      if (!run) break;
      out();
      raw(false);
      await run();
      process.exitCode = 0;
      out(dim("\n  Press any key to go back..."));
      raw(true);
      await key();
    }
  }
  raw(false);
  stdin.pause();
}

const [command, ...rest] = process.argv.slice(2);
switch (command) {
  case "start":
    await start({ quiet: rest.includes("--quiet") });
    break;
  case "stop":
    stop();
    break;
  case "restart":
    stop({ quiet: true });
    await sleep(1000);
    await start();
    break;
  case "status":
    await status();
    break;
  case "logs":
    logs(rest.find((arg) => !arg.startsWith("-")) ?? "api", rest.includes("-f") || rest.includes("--follow"));
    break;
  case "open":
    openBrowser();
    break;
  case "menu":
    await menu();
    break;
  case "setup":
    setup();
    break;
  case "migrate":
    process.exit(migrate() ? 0 : 1);
  case "autostart":
    autostart(rest[0]);
    break;
  case "doctor":
    await doctor();
    break;
  case "backup-verify":
    process.exit(runScript("backup/verify-cli.js", rest));
  case "restore":
    process.exit(await restore(rest));
  case "restore-test":
    process.exit(restoreTest(rest[0]));
  case undefined:
    if (process.stdin.isTTY && process.stdout.isTTY) await menu();
    else help();
    break;
  case "help":
  case "--help":
  case "-h":
    help();
    break;
  default:
    fail(`Unknown command: ${command}`);
    help();
}
