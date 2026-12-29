/** The "Photo Details" CSV from Apple's ZIP: capture time and favorite, recorded per file name. */
export type PhotoDetails = Map<string, { takenLocal: string | null; isFavorite: boolean }>;

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  for (const match of text.replace(/^\uFEFF/, "").matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    row.push(match[1]?.replaceAll('""', '"') ?? match[2] ?? "");
    if (match[3] === ",") continue;
    if (row.some(Boolean)) rows.push(row);
    row = [];
    if (match[3] === "") break;
  }
  return rows;
}

/** Contoh isi Apple: "Friday October 8,2021 4:58 PM GMT". */
function parseDate(value: string): string | null {
  const date = new Date(value.replace(/^[A-Za-z]+day\s+/, "").replace(/,(?=\d)/, ", "));
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function readPhotoDetails(csv: string, details: PhotoDetails): void {
  const [header = [], ...rows] = parseCsv(csv);
  const name = header.indexOf("imgName");
  const created = header.indexOf("originalCreationDate");
  const favorite = header.indexOf("favorite");
  if (name === -1) return;
  for (const row of rows) {
    const key = row[name]?.toLowerCase();
    if (key)
      details.set(key, {
        takenLocal: parseDate(row[created] ?? ""),
        isFavorite: row[favorite]?.toLowerCase() === "yes",
      });
  }
}
