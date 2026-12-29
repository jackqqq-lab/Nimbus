import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

process.env.DATA_DIR ??= (await import("node:os")).tmpdir();

const { downloadArguments, FORBIDDEN_ICLOUDPD_OPTIONS } = await import("./icloud.js");

test("icloudpd is never started with an option that deletes or changes photos in the real iCloud account", () => {
  const given = downloadArguments("someone@example.com");
  for (const option of FORBIDDEN_ICLOUDPD_OPTIONS)
    assert.equal(
      given.some((argument) => argument === option || argument.startsWith(`${option}=`)),
      false,
      `${option} must never be passed to icloudpd`,
    );
});

test("no other source file passes those options to icloudpd", async () => {
  const source = fileURLToPath(new URL("../../src", import.meta.url));
  const files = (await readdir(source, { recursive: true })).filter(
    (name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && !name.endsWith("icloud.ts"),
  );
  for (const name of files) {
    const text = await readFile(join(source, name), "utf8");
    for (const option of FORBIDDEN_ICLOUDPD_OPTIONS) assert.equal(text.includes(option), false, `${name} mentions ${option}`);
  }
});

const { stopIcloudpd, stopLeftoverIcloudpd, trackIcloudpd } = await import("./icloud.js");
const { spawn } = await import("node:child_process");
const { writeFileSync } = await import("node:fs");
const { config } = await import("../config.js");

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const idle = () => spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", windowsHide: true });
const gone = async (pid: number) => {
  for (let i = 0; i < 50 && alive(pid); i++) await new Promise((resolve) => setTimeout(resolve, 100));
  return !alive(pid);
};

test("stopIcloudpd stops every process the worker started", async () => {
  const child = idle();
  trackIcloudpd(child.pid!);
  stopIcloudpd();
  assert.equal(await gone(child.pid!), true);
});

test("a process left by a killed worker is stopped only when it still looks like icloudpd", async () => {
  const child = idle();
  const pidFile = join(config.dataDir, "icloudpd.pid");
  try {
    writeFileSync(pidFile, String(child.pid));
    assert.equal(stopLeftoverIcloudpd("icloudpd"), false, "pid reused by another program: leave it alone");
    assert.equal(alive(child.pid!), true);
    writeFileSync(pidFile, String(child.pid));
    assert.equal(stopLeftoverIcloudpd("node"), true);
    assert.equal(await gone(child.pid!), true);
    assert.equal(stopLeftoverIcloudpd("node"), false, "the pid file is removed after one check");
  } finally {
    child.kill();
  }
});
