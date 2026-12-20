import "./read-only.js";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import express, { type NextFunction, type Request, type Response } from "express";
import { encodedVideoPath, previewPath, thumbnailPath } from "../assets/files.js";
import { filterAssets, timelineColumns, UUID } from "../assets/filter.js";
import { sendMedia } from "../assets/send-media.js";
import { originalFiles, sendZip } from "../assets/zip.js";
import { verifyPassword } from "../auth/password.js";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { albums, assets, driveNodes, sharedLinks } from "../db/schema.js";
import { filesInside, inlineType, locate } from "../drive/drive.js";
import { sendDriveFile } from "../drive/send-file.js";
import { albumPage, assetPage, filePage, folderPage, messagePage, passwordPage } from "./page.js";

// Server terpisah untuk orang lain. Isinya hanya item di link yang masih berlaku, tanpa akses ke aplikasi utama.

type Link = typeof sharedLinks.$inferSelect;

const MAX_FAILURES = 5;
const LOCK_MS = 60_000;
const secret = randomBytes(32);
const failures = new Map<string, { count: number; lockedUntil: number }>();

const baseOf = (link: Link) => `/s/${link.token}`;
const linkOf = (response: Response) => response.locals.link as Link;
const proofFor = (link: Link) =>
  createHmac("sha256", secret).update(`${link.id}:${link.passwordHash}`).digest("base64url");

function isUnlocked(request: Request, link: Link): boolean {
  if (!link.passwordHash) return true;
  const given = Buffer.from(request.headers.cookie?.match(/(?:^|;\s*)nimbus_share=([\w-]+)/)?.[1] ?? "");
  const expected = Buffer.from(proofFor(link));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const notFound = (response: Response) =>
  void response
    .status(404)
    .send(messagePage("Link tidak berlaku", "Link ini sudah kedaluwarsa, dicabut, atau salah ketik."));

async function findLink(request: Request, response: Response, next: NextFunction): Promise<void> {
  const token = String(request.params.token);
  if (!/^[\w-]{22}$/.test(token)) return notFound(response);
  const [link] = await db
    .select()
    .from(sharedLinks)
    .where(and(eq(sharedLinks.token, token), gt(sharedLinks.expiresAt, new Date())));
  if (!link) return notFound(response);
  response.locals.link = link;
  next();
}

function requirePassword(request: Request, response: Response, next: NextFunction): void {
  const link = linkOf(response);
  if (isUnlocked(request, link)) return next();
  response.status(401).send(passwordPage(baseOf(link), null));
}

async function readAlbum(link: Link) {
  const [album] = await db.select().from(albums).where(eq(albums.id, link.albumId!));
  const items = await db
    .select(timelineColumns)
    .from(assets)
    .where(filterAssets(link.ownerId, { album: link.albumId! }))
    .orderBy(asc(assets.takenLocal), asc(assets.id));
  return {
    view: { base: baseOf(link), name: album!.name, expiresAt: link.expiresAt, allowDownload: link.allowDownload },
    items,
  };
}

async function isInAlbum(link: Link, id: string): Promise<boolean> {
  if (!link.albumId || !UUID.test(id)) return false;
  const found = await db
    .select({ id: assets.id })
    .from(assets)
    .where(and(filterAssets(link.ownerId, { album: link.albumId }), eq(assets.id, id)));
  return found.length > 0;
}

/** Item Drive, asalkan memang item yang dibagikan atau berada di dalamnya. */
async function findNode(link: Link, id: string) {
  if (!link.nodeId || !UUID.test(id)) return null;
  const found = await locate(link.ownerId, id).catch(() => null);
  return found && !found.trashed && found.chain.some((node) => node.id === link.nodeId) ? found : null;
}

async function showNode(link: Link, id: string, response: Response): Promise<void> {
  const found = await findNode(link, id);
  if (!found) return notFound(response);
  const { node } = found;
  const parent = node.id === link.nodeId ? null : node.parentId;
  if (!node.isFolder)
    return void response.send(filePage(baseOf(link), node, link.expiresAt, inlineType(node.name) !== null, parent));
  const children = await db
    .select()
    .from(driveNodes)
    .where(and(eq(driveNodes.parentId, node.id), isNull(driveNodes.deletedAt)));
  children.sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name, "id"));
  response.send(folderPage(baseOf(link), node.name, link.expiresAt, node.id, parent, children));
}

const app = express();
app.disable("x-powered-by");
app.use((_request, response, next) => {
  response.set({
    "Cache-Control": "private, no-store",
    "Content-Security-Policy":
      "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
  });
  next();
});

const share = express.Router({ mergeParams: true });
app.use("/s/:token", findLink, share);

share.post("/password", express.urlencoded({ extended: false, limit: "4kb" }), async (request, response) => {
  const link = linkOf(response);
  const state = failures.get(link.id) ?? { count: 0, lockedUntil: 0 };
  if (Date.now() < state.lockedUntil) {
    return void response
      .status(429)
      .send(passwordPage(baseOf(link), "Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi."));
  }
  // Dihitung sebelum diperiksa, supaya percobaan serentak tidak lolos dari batas.
  const locked = state.count + 1 >= MAX_FAILURES;
  failures.set(link.id, { count: locked ? 0 : state.count + 1, lockedUntil: locked ? Date.now() + LOCK_MS : 0 });

  const password: unknown = request.body?.password;
  if (!link.passwordHash || typeof password !== "string" || !(await verifyPassword(password, link.passwordHash))) {
    return void response.status(401).send(passwordPage(baseOf(link), "Password salah."));
  }
  failures.delete(link.id);
  response.cookie("nimbus_share", proofFor(link), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: baseOf(link),
  });
  response.redirect(303, baseOf(link));
});

share.use(requirePassword);

share.get("/", async (_request, response) => {
  const link = linkOf(response);
  if (link.nodeId) return showNode(link, link.nodeId, response);
  const { view, items } = await readAlbum(link);
  response.send(albumPage(view, items));
});

share.get("/zip", async (_request, response) => {
  const link = linkOf(response);
  if (!link.albumId || !link.allowDownload) return notFound(response);
  const { view, items } = await readAlbum(link);
  sendZip(
    response,
    `${view.name}.zip`,
    await originalFiles(
      link.ownerId,
      items.map((item) => item.id),
    ),
  );
});

share.get("/a/:id", async (request, response) => {
  const link = linkOf(response);
  if (!link.albumId) return notFound(response);
  const { view, items } = await readAlbum(link);
  const index = items.findIndex((item) => item.id === request.params.id);
  if (index === -1) return notFound(response);
  response.send(assetPage(view, items, index));
});

share.get("/a/:id/:file", async (request, response) => {
  const link = linkOf(response);
  const { id, file } = request.params as { id: string; file: string };
  if (!(await isInAlbum(link, id))) return notFound(response);
  if (file === "thumbnail") return sendMedia(response, thumbnailPath(id), "image/webp");
  if (file === "preview") return sendMedia(response, previewPath(id), "image/webp");
  if (file === "video") return sendMedia(response, encodedVideoPath(id), "video/mp4");
  if (file !== "original" || !link.allowDownload) return notFound(response);

  const files = await originalFiles(link.ownerId, [id]);
  // Live Photo terdiri dari dua file, jadi dikirim sebagai satu ZIP.
  if (files.length > 1) return sendZip(response, `${files[0]!.name}.zip`, files);
  response.download(files[0]!.path, files[0]!.name, { dotfiles: "allow" }, (error) => {
    if (error && !response.headersSent) notFound(response);
  });
});

share.get("/n/:id", (request, response) => showNode(linkOf(response), request.params.id, response));

share.get("/n/:id/:mode", async (request, response) => {
  const { id, mode } = request.params as { id: string; mode: string };
  const found = await findNode(linkOf(response), id);
  if (!found || (mode !== "open" && mode !== "download")) return notFound(response);
  const { node, path } = found;
  if (node.isFolder) return sendZip(response, `${node.name}.zip`, await filesInside(node, path));
  // Penampil PDF bawaan browser tidak jalan di bawah aturan halaman yang ketat.
  if (inlineType(node.name) === "application/pdf") response.removeHeader("Content-Security-Policy");
  sendDriveFile(response, path, node.name, mode === "download");
});

app.use((_request, response) => notFound(response));
app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  console.error("Server berbagi bermasalah:", error);
  if (response.headersSent) return void response.destroy();
  response.status(500).send(messagePage("Belum bisa dibuka", "Coba lagi sebentar lagi."));
});

app.listen(config.sharePort, "127.0.0.1", () =>
  console.log(`Server berbagi siap di http://localhost:${config.sharePort}`),
);
