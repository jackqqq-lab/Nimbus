/** The "Photo Details" CSV from Apple's ZIP: capture time and favorite, recorded per file name. A name that appears twice with different rows is left without details. */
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

/** Example from Apple: "Friday October 8,2021 4:58 PM GMT". */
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
    if (!key) continue;
    const next = { takenLocal: parseDate(row[created] ?? ""), isFavorite: row[favorite]?.toLowerCase() === "yes" };
    const known = details.get(key);
    // Two different photos can share a name. Guessing would give one of them the other's date and favorite, so
    // a name with conflicting rows gets neither: the import then uses the file's own date and no favorite.
    const conflict = known && (known.takenLocal !== next.takenLocal || known.isFavorite !== next.isFavorite);
    details.set(key, conflict ? { takenLocal: null, isFavorite: false } : next);
  }
}
