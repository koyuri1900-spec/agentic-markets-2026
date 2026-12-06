// Sellers the auditor knows about. Read from ENS (parent name's `agentmarket.sellers` record
// plus each seller's own records); the static list is only a fallback when Sepolia is unreachable.
import { discoverSellers, ENS_PARENT } from "./ens.js";

export type Seller = {
  id: string; name: string; capability: string; url: string; ensUrl?: string;
  ensStatus?: string; // the verdict currently written in ENS
  ensScore?: string; // the score currently written in ENS
  price?: string; payTo?: string; method?: string; body?: unknown; operator?: string;
};

const FALLBACK: Seller[] = [
  { id: "weather", name: `weather.${ENS_PARENT}`, capability: "weather", url: process.env.WEATHER_URL ?? "http://localhost:4101/weather" },
  { id: "bad", name: `bad.${ENS_PARENT}`, capability: "weather", url: process.env.BAD_URL ?? "http://localhost:4103/weather" },
];

// The endpoint is always taken from ENS. When the auditor runs on the same machine as our own
// public gateway, it calls that gateway locally instead of going out and back through the tunnel.
const LOCAL_GATEWAY = process.env.LOCAL_GATEWAY ?? "http://localhost:4000/";
const viaLocal = (url: string) => {
  const pub = process.env.PUBLIC_URL;
  if (process.env.PREFER_LOCAL === "0") return url;
  if (pub && url.startsWith(pub)) return LOCAL_GATEWAY + url.slice(pub.length);
  // our quick-tunnel URL changes on restart; an endpoint on an older tunnel still means our own gateway
  const m = url.match(/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/(s\/.*)$/);
  return m ? LOCAL_GATEWAY + m[1] : url;
};

let cache: { at: number; list: Seller[] } | undefined;
export async function loadSellers(): Promise<Seller[]> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.list;
  try {
    const found = (await discoverSellers()).filter(s => s.url);
    if (!found.length) throw new Error("no sellers in ENS");
    cache = { at: Date.now(), list: found.map(s => ({ id: s.name.split(".")[0]!, name: s.name, capability: s.capability, url: viaLocal(s.url), ensUrl: s.url, ensStatus: s.status, ensScore: s.score, price: s.price, payTo: s.payTo, method: s.method || undefined, body: s.body ? JSON.parse(s.body) : undefined, operator: s.operator || undefined })) };
    return cache.list;
  } catch (e) {
    console.warn(`ENS discovery failed (${(e as Error).message}); using fallback list`);
    return FALLBACK;
  }
}
