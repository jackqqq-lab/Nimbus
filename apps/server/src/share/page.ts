import type { TimelineAsset } from "@nimbus/shared";

const escape = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const STYLE = `
:root{color-scheme:light dark;--bg:#f8fafc;--surface:#fff;--text:#0f172a;--muted:#475569;--border:#e2e8f0;--accent:#2563eb;--fg:#fff;--danger:#b91c1c}
@media(prefers-color-scheme:dark){:root{--bg:#0b1120;--surface:#131c2e;--text:#f1f5f9;--muted:#a3b1c6;--border:#26334a;--accent:#60a5fa;--fg:#0b1120;--danger:#fca5a5}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,sans-serif}
header{display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:16px;max-width:1280px;margin:auto}
h1{font-size:24px;line-height:1.25;margin:0;overflow-wrap:anywhere}header div{flex:1;min-width:200px}p{margin:0;color:var(--muted);font-size:14px}
a,button{color:inherit;font:inherit}.button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border:0;border-radius:99px;background:var(--accent);color:var(--fg);font-weight:600;text-decoration:none;cursor:pointer}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
main{max-width:1280px;margin:auto;padding:0 16px 48px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(160px,30vw),1fr));gap:3px}
.grid a{position:relative;aspect-ratio:1;background:var(--border);border-radius:4px;overflow:hidden}.grid img{width:100%;height:100%;object-fit:cover;display:block}
.grid span{position:absolute;right:4px;bottom:4px;padding:2px 8px;border-radius:99px;background:rgba(15,23,42,.7);color:#fff;font-size:12px;font-weight:600}
ul{list-style:none;margin:0;padding:0;border:1px solid var(--border);border-radius:12px;background:var(--surface)}li+li{border-top:1px solid var(--border)}
li a{display:flex;justify-content:space-between;gap:16px;align-items:center;min-height:52px;padding:8px 16px;text-decoration:none;overflow-wrap:anywhere}li small{color:var(--muted);white-space:nowrap}
form{display:grid;gap:16px;max-width:360px;margin:20vh auto 0;padding:0 16px}label{display:grid;gap:6px;font-weight:600}
input{min-height:44px;padding:0 12px;border:1px solid var(--muted);border-radius:8px;background:var(--surface);color:inherit;font:inherit}.error{color:var(--danger)}
.view{display:grid;gap:16px;justify-items:center}.view img,.view video{max-width:100%;max-height:75dvh;border-radius:8px}nav{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}`;

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`;
}

const until = (expiresAt: Date) =>
  `This link is valid until ${new Intl.DateTimeFormat("en", { dateStyle: "long", timeStyle: "short" }).format(expiresAt)}`;

const header = (title: string, meta: string, action = "") =>
  `<header><div><h1>${escape(title)}</h1><p>${meta}</p></div>${action}</header>`;

const button = (href: string, label: string) => `<a class="button" href="${href}">${label}</a>`;

export const messagePage = (title: string, text: string) =>
  page(title, `<main><form><h1>${escape(title)}</h1><p>${escape(text)}</p></form></main>`);

export const passwordPage = (base: string, error: string | null) =>
  page(
    "Enter the password",
    `<main><form method="post" action="${base}/password"><h1>Enter the password</h1><p>Ask the person who sent you this link for the password.</p>${
      error ? `<p class="error" role="alert">${escape(error)}</p>` : ""
    }<label>Password<input type="password" name="password" required autofocus autocomplete="off"></label><button class="button">Open</button></form></main>`,
  );

type AlbumPage = { base: string; name: string; expiresAt: Date; allowDownload: boolean };

export function albumPage({ base, name, expiresAt, allowDownload }: AlbumPage, items: TimelineAsset[]): string {
  const tiles = items.map(
    ({ id, kind }, index) =>
      `<a href="${base}/a/${id}" aria-label="${kind === "video" ? "Video" : "Photo"} ${index + 1}"><img src="${base}/a/${id}/thumbnail" alt="" loading="lazy">${
        kind === "video" ? "<span>Video</span>" : ""
      }</a>`,
  );
  return page(
    name,
    header(
      name,
      `${items.length} ${items.length === 1 ? "item" : "items"}. ${until(expiresAt)}.`,
      allowDownload && items.length > 0 ? button(`${base}/zip`, "Download all") : "",
    ) + `<main><div class="grid">${tiles.join("")}</div>${items.length === 0 ? "<p>This album is empty.</p>" : ""}</main>`,
  );
}

export function assetPage({ base, name, allowDownload }: AlbumPage, items: TimelineAsset[], index: number): string {
  const { id, kind } = items[index]!;
  const media =
    kind === "video"
      ? `<video src="${base}/a/${id}/video" poster="${base}/a/${id}/preview" controls playsinline></video>`
      : `<img src="${base}/a/${id}/preview" alt="Photo ${index + 1} of ${items.length}">`;
  const links = [
    index > 0 && button(`${base}/a/${items[index - 1]!.id}`, "Previous"),
    index < items.length - 1 && button(`${base}/a/${items[index + 1]!.id}`, "Next"),
    allowDownload && button(`${base}/a/${id}/original`, "Download"),
    button(base, "All photos"),
  ];
  return page(
    name,
    `<main><div class="view" style="padding-top:16px">${media}<p>${index + 1} of ${items.length}</p><nav>${links.filter(Boolean).join("")}</nav></div></main>`,
  );
}

export type SharedNode = { id: string; name: string; isFolder: boolean; size: number };

const formatSize = (bytes: number) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(bytes < 1e6 ? bytes / 1e3 : bytes / 1e6) +
  (bytes < 1e6 ? " KB" : " MB");

export function folderPage(
  base: string,
  name: string,
  expiresAt: Date,
  current: string,
  parent: string | null,
  nodes: SharedNode[],
): string {
  const rows = nodes.map(
    ({ id, name, isFolder, size }) =>
      `<li><a href="${base}/n/${id}"><span>${escape(name)}</span><small>${isFolder ? "Folder" : formatSize(size)}</small></a></li>`,
  );
  return page(
    name,
    header(name, `${until(expiresAt)}.`, button(`${base}/n/${current}/download`, "Download all")) +
      `<main>${parent ? `<p style="padding:8px 0"><a href="${base}/n/${parent}">Back to the previous folder</a></p>` : ""}${
        rows.length > 0 ? `<ul>${rows.join("")}</ul>` : "<p>This folder is empty.</p>"
      }</main>`,
  );
}

export const filePage = (
  base: string,
  { id, name, size }: SharedNode,
  expiresAt: Date,
  canOpen: boolean,
  parent: string | null,
) =>
  page(
    name,
    header(name, `${formatSize(size)}. ${until(expiresAt)}.`) +
      `<main><nav style="justify-content:start">${button(`${base}/n/${id}/download`, "Download")}${canOpen ? button(`${base}/n/${id}/open`, "Open") : ""}${
        parent ? button(`${base}/n/${parent}`, "Back") : ""
      }</nav></main>`,
  );
