import { execFile } from "node:child_process";
import { BadRequestException, Body, ConflictException, Controller, HttpCode, Post } from "@nestjs/common";
import { promisify } from "node:util";
import { lastPickDir, rememberPick } from "./last-pick.js";

const run = promisify(execFile);

// Folder awal dikirim sebagai literal PowerShell satu kutip, jadi kutipnya digandakan.
const SCRIPTS = {
  folder: (dir: string) => `$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.ShowNewFolderButton = $true
$d.SelectedPath = '${dir.replaceAll("'", "''")}'`,
  zip: (dir: string) => `$d = New-Object System.Windows.Forms.OpenFileDialog
$d.Filter = 'File ZIP (*.zip)|*.zip'
$d.InitialDirectory = '${dir.replaceAll("'", "''")}'`,
};

let open = false;

/** Membuka jendela File Explorer di komputer tempat Nimbus berjalan, lalu mengembalikan pilihannya. */
async function pick(kind: keyof typeof SCRIPTS): Promise<string | null> {
  if (process.platform !== "win32") throw new BadRequestException("Jendela pilihan hanya tersedia di Windows.");
  if (open) throw new ConflictException("Jendela pilihan masih terbuka.");
  open = true;
  // Jendela induk tak terlihat dan paling depan, supaya dialognya tidak tertutup browser.
  const script = `Add-Type -AssemblyName System.Windows.Forms
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen' }
$owner.Show()
${SCRIPTS[kind](await lastPickDir())}
if ($d.ShowDialog($owner) -eq 'OK') { if ($d -is [System.Windows.Forms.FolderBrowserDialog]) { $d.SelectedPath } else { $d.FileName } }
$owner.Dispose()`;
  try {
    const { stdout } = await run(
      "powershell.exe",
      ["-NoProfile", "-STA", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
      { timeout: 10 * 60 * 1000, windowsHide: false },
    );
    const picked = stdout.trim();
    if (picked) await rememberPick(kind, picked);
    return picked || null;
  } finally {
    open = false;
  }
}

@Controller("system")
export class SystemController {
  @HttpCode(200)
  @Post("pick")
  async pick(@Body("kind") kind: unknown) {
    if (kind !== "folder" && kind !== "zip") throw new BadRequestException("Jenis pilihan tidak dikenal.");
    return { path: await pick(kind) };
  }
}
