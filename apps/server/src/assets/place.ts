import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { assetExif } from "../db/schema.js";

const ENDPOINT = "https://nominatim.openstreetmap.org/reverse";
// Aturan Nominatim: paling banyak satu permintaan per detik.
const GAP_MS = 1100;

let chain: Promise<unknown> = Promise.resolve();
const pending = new Set<string>();

type Address = Record<string, string | undefined>;

/** "Bandung, Jawa Barat": the smallest known place, then its province. */
function describe(address: Address): string {
  const area =
    address.city ?? address.town ?? address.village ?? address.municipality ?? address.county ?? address.suburb;
  return [area, address.state ?? address.country].filter(Boolean).join(", ");
}

async function lookup(latitude: number, longitude: number): Promise<string | null> {
  const url = `${ENDPOINT}?format=jsonv2&zoom=12&accept-language=id&lat=${latitude}&lon=${longitude}`;
  // Only the coordinates are sent, with a generic client name.
  const response = await fetch(url, { headers: { "User-Agent": "Nimbus-photo-library" }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) return null;
  const body = (await response.json()) as { address?: Address };
  return body.address ? describe(body.address) : "";
}

/**
 * Looks up the place name in the background and stores it, so the next request gets the answer right away.
 * Failing (no internet, rate limited) means it is retried another time.
 */
export function resolvePlace(assetId: string, latitude: number, longitude: number): void {
  if (pending.has(assetId)) return;
  pending.add(assetId);
  chain = chain
    .then(async () => {
      const place = await lookup(latitude, longitude);
      if (place !== null) await db.update(assetExif).set({ place }).where(eq(assetExif.assetId, assetId));
      await new Promise((done) => setTimeout(done, GAP_MS));
    })
    .catch(() => undefined)
    .finally(() => pending.delete(assetId));
}
