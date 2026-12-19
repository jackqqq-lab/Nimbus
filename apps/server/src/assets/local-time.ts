/** "2025:09:27 16:37:37+07:00" menjadi "2025-09-27 16:37:37", atau null kalau tidak sah. */
export function parseExifLocalTime(value: unknown): string | null {
  const match = String(value ?? "").match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
  if (!match) return null;

  const [, year, month, day, hour, minute, second] = match;
  const iso = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  const date = new Date(`${iso}Z`);
  if (Number(year) < 1900 || Number.isNaN(date.getTime()) || !date.toISOString().startsWith(iso)) return null;
  return iso.replace("T", " ");
}

/** Waktu setempat laptop ini, dipakai kalau file tidak menyimpan tanggal. */
export function toLocalTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}
