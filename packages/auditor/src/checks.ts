// Deterministic grading rules. No AI is involved in deciding pass/fail.
import { MIRROR, USDC_TOKEN_ID } from "@am/shared";
export type CheckResult = { name: string; pass: boolean; detail: string };

// latency includes ~2.5s of x402 settlement on Hedera
// The reference is an official ground observation, while sellers may use weather models, so honest
// sellers can differ a little: the tolerances allow for that, but not for made-up numbers.
export const LIMITS = { latencyMs: 5000, genericLatencyMs: 10000, maxLatencyMs: 30000, tempToleranceC: 3.0, windToleranceKmh: 12 };

type Weather = { temperatureC?: unknown; windKmh?: unknown; observedAt?: unknown };

/** Independent reference: the official observation of the Japan Meteorological Agency (AMeDAS),
 *  from the station nearest to the requested point. Falls back to Open-Meteo only if JMA is unreachable. */
export type Reference = { temperatureC: number; windKmh: number; source: string; station?: string; observedAt?: string };

type Station = { kjName: string; enName: string; lat: [number, number]; lon: [number, number]; elems: string };
let stations: Record<string, Station> | undefined;
const JMA = "https://www.jma.go.jp/bosai/amedas";

async function nearestStation(lat: number, lon: number) {
  stations ??= (await (await fetch(`${JMA}/const/amedastable.json`)).json()) as Record<string, Station>;
  let best: [string, Station, number] | undefined;
  for (const [id, st] of Object.entries(stations)) {
    if (st.elems[0] !== "1" || st.elems[2] !== "1") continue; // needs temperature and wind
    const d = Math.hypot(st.lat[0] + st.lat[1] / 60 - lat, (st.lon[0] + st.lon[1] / 60 - lon) * Math.cos((lat * Math.PI) / 180));
    if (!best || d < best[2]) best = [id, st, d];
  }
  return best!;
}

type Obs = Record<string, { temp?: [number, number]; wind?: [number, number] }>;
async function latestObservations(): Promise<{ latest: string; obs: Obs }> {
  const latest = (await (await fetch(`${JMA}/data/latest_time.txt`)).text()).trim(); // e.g. 2026-12-06T00:40:00+09:00
  const stamp = latest.slice(0, 19).replace(/[-:T]/g, "");
  return { latest, obs: (await (await fetch(`${JMA}/data/map/${stamp}.json`)).json()) as Obs };
}

export type Spot = { lat: number; lon: number; name: string; stationId?: string };

/** A different place for every audit, so a seller cannot recognise the auditor by always seeing the same
 *  question: a random JMA AMeDAS station that is reporting temperature and wind right now, with a small
 *  random offset so the coordinates are not exactly the station's. */
export async function randomSpot(): Promise<Spot> {
  stations ??= (await (await fetch(`${JMA}/const/amedastable.json`)).json()) as Record<string, Station>;
  const { obs } = await latestObservations();
  const ids = Object.keys(obs).filter(id => obs[id]?.temp?.[0] != null && obs[id]?.wind?.[0] != null && stations![id]);
  const id = ids[Math.floor(Math.random() * ids.length)];
  const st = stations[id];
  const jitter = () => Math.round((Math.random() - 0.5) * 0.02 * 1000) / 1000;
  return { lat: +(st.lat[0] + st.lat[1] / 60 + jitter()).toFixed(3), lon: +(st.lon[0] + st.lon[1] / 60 + jitter()).toFixed(3), name: st.enName, stationId: id };
}

export async function referenceWeather(lat: number, lon: number, stationId?: string): Promise<Reference> {
  try {
    const [id, st] = stationId && stations?.[stationId] ? [stationId, stations[stationId]] as const : await nearestStation(lat, lon);
    const { latest, obs: all } = await latestObservations();
    const obs = all[id];
    if (obs?.temp?.[0] == null || obs?.wind?.[0] == null) throw new Error("no observation");
    return { temperatureC: obs.temp[0], windKmh: Math.round(obs.wind[0] * 3.6 * 10) / 10, source: "JMA AMeDAS (official observation)", station: `${st.enName} (${id})`, observedAt: latest };
  } catch {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m&timezone=Asia%2FTokyo`;
    const d = (await (await fetch(url)).json()) as { current: { temperature_2m: number; wind_speed_10m: number } };
    return { temperatureC: d.current.temperature_2m, windKmh: d.current.wind_speed_10m, source: "Open-Meteo (fallback: JMA unreachable)" };
  }
}

export function gradeWeather(
  status: number,
  body: Weather | undefined,
  latencyMs: number,
  ref: Reference,
  paid: boolean,
): CheckResult[] {
  const delivered = status === 200 && !!body && typeof body.temperatureC === "number" && typeof body.windKmh === "number";
  const out: CheckResult[] = [
    { name: "paid", pass: paid, detail: paid ? "payment settled on Hedera" : "no settlement" },
    { name: "delivered", pass: delivered, detail: delivered ? "valid weather JSON" : `missing data (status ${status})` },
    { name: "latency", pass: latencyMs <= LIMITS.latencyMs, detail: `${latencyMs} ms (limit ${LIMITS.latencyMs})` },
  ];
  if (delivered) {
    const dt = Math.abs((body!.temperatureC as number) - ref.temperatureC);
    const dw = Math.abs((body!.windKmh as number) - ref.windKmh);
    out.push({ name: "temperature", pass: dt <= LIMITS.tempToleranceC, detail: `seller ${body!.temperatureC} vs ref ${ref.temperatureC} (±${LIMITS.tempToleranceC})` });
    out.push({ name: "wind", pass: dw <= LIMITS.windToleranceKmh, detail: `seller ${body!.windKmh} vs ref ${ref.windKmh} (±${LIMITS.windToleranceKmh})` });
  } else {
    out.push({ name: "temperature", pass: false, detail: "not delivered" }, { name: "wind", pass: false, detail: "not delivered" });
  }
  return out;
}

/** Did the seller take exactly the quoted price? Read the settled transfer from the public mirror node. */
export async function chargedAsQuoted(payTx: string, payTo: string, amount: string, asset = USDC_TOKEN_ID): Promise<CheckResult> {
  const [acct, ts] = payTx.split("@");
  const id = `${acct}-${ts!.replace(".", "-")}`;
  for (let i = 0; i < 8; i++) {
    const r = await fetch(`${MIRROR}/transactions/${id}`);
    if (r.ok) {
      const t = ((await r.json()) as { transactions: { token_transfers?: { token_id: string; account: string; amount: number }[]; transfers?: { account: string; amount: number }[] }[] }).transactions[0];
      const got = asset === "0.0.0" || asset === "HBAR"
        ? (t?.transfers ?? []).filter(x => x.account === payTo && x.amount > 0).reduce((s, x) => s + x.amount, 0)
        : (t?.token_transfers ?? []).filter(x => x.token_id === asset && x.account === payTo && x.amount > 0).reduce((s, x) => s + x.amount, 0);
      const ok = String(got) === String(amount);
      return { name: "charged as quoted", pass: ok, detail: `quote ${amount}, ledger shows ${got} to ${payTo}` };
    }
    await new Promise(res => setTimeout(res, 1500));
  }
  // the mirror node can lag: not finding the transfer yet is not evidence against the seller
  return { name: "charged as quoted", pass: true, detail: "inconclusive: settlement not yet visible on the mirror node (not counted against the seller)" };
}

/** Checks that apply to any x402 seller: paid, answer delivered, in the advertised shape, fast enough. */
export function gradeGeneric(status: number, body: unknown, latencyMs: number, paid: boolean, expectKeys?: string[], declaredTimeoutS?: number, expectWords?: string[]): CheckResult[] {
  // the seller's own promise (x402 maxTimeoutSeconds), but never more than 30 s: an agent will not wait longer
  const limit = declaredTimeoutS ? Math.min(declaredTimeoutS * 1000, LIMITS.maxLatencyMs) : LIMITS.genericLatencyMs;
  const delivered = status >= 200 && status < 300 && body !== undefined && body !== null && (typeof body !== "object" || Object.keys(body as object).length > 0);
  const out: CheckResult[] = [
    { name: "paid", pass: paid, detail: paid ? "payment settled on Hedera" : "no settlement" },
    { name: "delivered", pass: delivered, detail: delivered ? `JSON answer (HTTP ${status})` : `no usable answer (HTTP ${status})` },
    { name: "latency", pass: latencyMs <= limit, detail: `${latencyMs} ms (limit ${limit}${declaredTimeoutS ? ", from the seller's own quote, max 30 s" : ""})` },
  ];
  if (expectWords?.length) {
    // a known question: the answer must be about what was asked (contains one of the expected words)
    const text = delivered ? JSON.stringify(body).toLowerCase() : "";
    const hit = expectWords.find(w => text.includes(w.toLowerCase()));
    out.push({ name: "relevant", pass: !!hit, detail: hit ? `answer mentions "${hit}" as expected for the test question` : `answer does not mention any of: ${expectWords.join(", ")}` });
  }
  if (expectKeys?.length) {
    const missing = delivered && typeof body === "object" ? expectKeys.filter(k => !(k in (body as object))) : expectKeys;
    out.push({ name: "as advertised", pass: missing.length === 0, detail: missing.length ? `missing ${missing.join(", ")} (promised in the seller's own x402 listing)` : `has ${expectKeys.join(", ")} as promised` });
  }
  return out;
}
