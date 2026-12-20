#!/usr/bin/env node
// CLI Nimbus: jalankan, hentikan, dan pasang jalan otomatis di Windows. Tanpa dependensi.
import { execFileSync, execSync, spawn } from "node:child_process";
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
const banner = () => out(`\n  ${cyan("●")} ${bold("nimbus")}  ${dim("perpustakaan foto pribadi")}\n`);

/** Kotak berjudul. Lebarnya mengikuti baris terpanjang. */
function box(title, rows) {
  const width = Math.max(strip(title).length + 2, ...rows.map((row) => strip(row).length));
  out(`  ${dim("╭─")} ${bold(title)} ${dim("─".repeat(width - strip(title).length - 1) + "╮")}`);
  for (const row of rows) out(`  ${dim("│")} ${row}${" ".repeat(width - strip(row).length)} ${dim("│")}`);
  out(`  ${dim("╰" + "─".repeat(width + 2) + "╯")}`);
}

/** Spinner satu baris selama `task` berjalan. Di luar terminal hanya menjalankan task. */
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

/** Baca .env sederhana: KEY=VALUE, boleh bertanda kutip. Variabel lingkungan yang sudah ada menang. */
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

async function start({ quiet = false } = {}) {
  const say = quiet ? () => {} : out;
  const wait = (label, check, seconds) => (quiet ? waitFor(check, seconds) : spin(label, () => waitFor(check, seconds)));
  const pids = readPids();
  const running = SERVICES.filter((service) => pids[service.name] && alive(pids[service.name]));
  if (running.length === SERVICES.length) return say(green("Nimbus sudah berjalan."), dim(url));
  if (!existsSync(join(ROOT, ".env"))) return fail("File .env belum ada. Salin .env.example menjadi .env, isi password PostgreSQL, lalu jalankan: nimbus setup");
  if (!built()) return fail("Nimbus belum dibangun. Jalankan: nimbus setup");

  const host = env.PGHOST || "127.0.0.1";
  const pgPort = Number(env.PGPORT) || 5432;
  if (!(await portOpen(host, pgPort))) {
    if (!(await wait(`Menunggu PostgreSQL di ${host}:${pgPort}`, () => portOpen(host, pgPort), 90))) return fail(`PostgreSQL tidak menjawab di ${host}:${pgPort}. Nyalakan servicenya dulu.`);
  }

  mkdirSync(LOGS, { recursive: true });
  for (const service of SERVICES) {
    if (pids[service.name] && alive(pids[service.name])) continue;
    if (service.port && (await portOpen("127.0.0.1", service.port))) return fail(`Port ${service.port} (${service.name}) sudah dipakai program lain. Hentikan dulu, atau ubah di .env.`);
    const logFile = join(LOGS, `${service.name}.log`);
    // Log tidak dibiarkan tumbuh tanpa batas.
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

  if (await wait("Menunggu API siap", () => portOpen("127.0.0.1", PORTS.api), 40)) say(`${green("✓")} Nimbus siap: ${cyan(url)}`);
  else fail("API belum menjawab setelah 40 detik. Lihat: nimbus logs api");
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
  // Hanya proses yang dijalankan CLI ini yang dihentikan.
  for (const service of [...SERVICES].reverse()) {
    const pid = pids[service.name];
    if (pid && alive(pid)) {
      killTree(pid);
      stopped++;
      if (!quiet) out(`${red("■")} ${service.name}`);
    }
  }
  rmSync(PIDS, { force: true });
  if (!quiet) out(stopped ? green("Nimbus dihentikan.") : dim("Tidak ada yang berjalan."));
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
    const state = up ? green("berjalan") : listening ? yellow("jalan di luar CLI") : dim("mati");
    return `${dot} ${service.name.padEnd(7)} ${state}${" ".repeat(Math.max(0, 20 - strip(state).length))}${dim(service.port ? `:${service.port}` : "")}${up ? dim(`  pid ${pid}`) : ""}`;
  });
  lines.push("", `${autostartInstalled() ? green("●") : dim("○")} autostart ${autostartInstalled() ? green("aktif") : dim("mati")}`);
  if (rows.every((row) => row.up)) lines.push(`${cyan("↗")} ${cyan(url)}`);
  box("Layanan", lines);
}

async function status() {
  banner();
  showStatus(await snapshot());
}

function logs(name, follow) {
  const service = SERVICES.find((item) => item.name === name);
  if (!service) return fail(`Pilih salah satu: ${SERVICES.map((item) => item.name).join(", ")}`);
  const file = join(LOGS, `${name}.log`);
  if (!existsSync(file)) return fail(`Belum ada log untuk ${name}.`);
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
  out(green("Selesai. Jalankan: nimbus start"));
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
  if (!win) return fail("Jalan otomatis hanya untuk Windows.");
  if (action === "status" || !action) return out(autostartInstalled() ? green("Nimbus jalan otomatis saat login Windows.") : dim("Jalan otomatis mati. Aktifkan: nimbus autostart on"));
  if (action === "off") {
    if (!autostartInstalled()) return out(dim("Sudah mati."));
    execFileSync("schtasks", ["/Delete", "/TN", TASK, "/F"], { stdio: "ignore" });
    return out(green("Jalan otomatis dimatikan."));
  }
  if (action !== "on") return fail("Pakai: nimbus autostart on | off | status");
  mkdirSync(STATE, { recursive: true });
  // wscript menjalankan CLI tanpa jendela konsol yang berkedip.
  const script = join(STATE, "start-hidden.vbs");
  const cli = fileURLToPath(import.meta.url);
  writeFileSync(script, `CreateObject("WScript.Shell").Run """${process.execPath}"" ""${cli}"" start --quiet", 0, False\r\n`);
  // Jeda 20 detik memberi waktu PostgreSQL dan jaringan siap setelah login.
  execSync(`schtasks /Create /TN ${TASK} /TR "wscript.exe \\"${script}\\"" /SC ONLOGON /DELAY 0000:20 /RL LIMITED /F`, { stdio: "ignore" });
  out(green("Nimbus akan jalan otomatis setiap kali kamu login ke Windows."), dim("Matikan: nimbus autostart off"));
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
    ["ffmpeg di PATH", () => which("ffmpeg")],
    ["exiftool di PATH", () => which("exiftool")],
    ["Sudah dibangun (nimbus setup)", built],
    [`PostgreSQL ${env.PGHOST || "127.0.0.1"}:${env.PGPORT || 5432}`, () => portOpen(env.PGHOST || "127.0.0.1", Number(env.PGPORT) || 5432)],
    ["Folder data (DATA_DIR)", () => Boolean(env.DATA_DIR) && existsSync(env.DATA_DIR)],
  ];
  let bad = 0;
  for (const [label, test] of checks) {
    const ok = await test();
    if (!ok) bad++;
    out(`  ${ok ? green("✓") : red("✗")} ${label}`);
  }
  out(bad ? yellow(`${bad} hal perlu diperbaiki.`) : green("Semua siap."));
}

function fail(message) {
  console.error(red(message));
  process.exitCode = 1;
}

function openBrowser() {
  execSync(win ? `start "" "${url}"` : `xdg-open "${url}"`, { stdio: "ignore" });
}

const COMMANDS = [
  ["start", "Jalankan semua layanan di latar belakang"],
  ["stop", "Hentikan semuanya"],
  ["restart", "Hentikan lalu jalankan lagi"],
  ["status", "Lihat layanan yang berjalan"],
  ["logs <layanan> [-f]", "Baca log: api, worker, share, web. -f untuk mengikuti"],
  ["open", "Buka Nimbus di browser"],
  ["setup", "Pasang paket, bangun aplikasi, siapkan database"],
  ["autostart on|off|status", "Jalan otomatis saat login Windows"],
  ["doctor", "Periksa Node, .env, ffmpeg, exiftool, PostgreSQL"],
  ["menu", "Menu interaktif (juga muncul bila `nimbus` dijalankan tanpa perintah)"],
  ["help", "Tampilkan bantuan ini"],
];

function help() {
  banner();
  out(`  ${bold("Pemakaian")}  nimbus ${dim("<perintah>")}\n`);
  const width = Math.max(...COMMANDS.map(([name]) => name.length));
  for (const [name, text] of COMMANDS) out(`  ${cyan(name.padEnd(width))}  ${text}`);
  out(`\n  ${bold("Contoh")}`);
  out(dim("  nimbus start              # nyalakan Nimbus"));
  out(dim("  nimbus logs web -f        # ikuti log web"));
  out(dim("  nimbus autostart on       # jalan sendiri setiap login\n"));
}

/** Menu panah atas/bawah. Status layanan diperbarui setiap kali menu digambar ulang. */
async function menu() {
  const items = [
    ["Jalankan", () => start()],
    ["Hentikan", async () => stop()],
    ["Mulai ulang", async () => (stop({ quiet: true }), await sleep(1000), start())],
    ["Lihat log API", async () => logs("api", false)],
    ["Buka di browser", async () => openBrowser()],
    ["Jalan otomatis: nyalakan atau matikan", async () => autostart(autostartInstalled() ? "off" : "on")],
    ["Periksa kebutuhan", () => doctor()],
    ["Keluar", null],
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
    out(dim("\n  ↑↓ pilih   Enter jalankan   q keluar"));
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
      out(dim("\n  Tekan tombol apa saja untuk kembali..."));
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
  case "autostart":
    autostart(rest[0]);
    break;
  case "doctor":
    await doctor();
    break;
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
    fail(`Perintah tidak dikenal: ${command}`);
    help();
}
