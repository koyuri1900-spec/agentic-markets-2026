// Sellers the auditor knows about. Read from ENS (parent name's `agentmarket.sellers` record
// plus each seller's own records); the static list is only a fallback when Sepolia is unreachable.
import { discoverSellers, ENS_PARENT } from "./ens.js";

export type Seller = { id: string; name: string; capability: string; url: string; ensStatus?: string };

const FALLBACK: Seller[] = [
  { id: "weather", name: `weather.${ENS_PARENT}`, capability: "weather", url: process.env.WEATHER_URL ?? "http://localhost:4101/weather" },
  { id: "bad", name: `bad.${ENS_PARENT}`, capability: "weather", url: process.env.BAD_URL ?? "http://localhost:4103/weather" },
];

let cache: { at: number; list: Seller[] } | undefined;
export async function loadSellers(): Promise<Seller[]> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.list;
  try {
    const found = (await discoverSellers()).filter(s => s.url);
    if (!found.length) throw new Error("no sellers in ENS");
    cache = { at: Date.now(), list: found.map(s => ({ id: s.name.split(".")[0]!, name: s.name, capability: s.capability, url: s.url, ensStatus: s.status })) };
    return cache.list;
  } catch (e) {
    console.warn(`ENS discovery failed (${(e as Error).message}); using fallback list`);
    return FALLBACK;
  }
}
