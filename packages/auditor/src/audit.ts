// One audit of one seller, step by step. Used by the command-line round (run-audit.ts)
// and by the live page (server.ts), which streams every step to the browser.
import { hashscanTx } from "@am/shared";
import type { Seller } from "./sellers.js";
import { buy } from "./pay.js";
import { gradeWeather, gradeGeneric, chargedAsQuoted, referenceWeather, randomSpot, type Spot, type CheckResult, type Reference } from "./checks.js";
import { publish, type AuditRecord } from "./hcs.js";

/** Where weather sellers are asked about: a new random JMA station for every audit (see randomSpot). */
export const SPOT = { mode: "random", name: "a random JMA AMeDAS station in Japan, new for every audit" };

export type Step =
  | { step: "discover"; seller: string; url: string; price?: string; payTo?: string; ensStatus?: string; capability?: string; operator?: string }
  | { step: "paid"; seller: string; amount: string; payTo: string; payTx: string; link: string; ms: number }
  | { step: "unpaid"; seller: string; status: number }
  | { step: "answer"; seller: string; got: unknown; ref?: Reference; expectKeys?: string[]; spot?: Spot }
  | { step: "graded"; seller: string; ok: boolean; checks: CheckResult[] }
  | { step: "recorded"; seller: string; seq: string; link: string }
  | { step: "error"; seller: string; message: string };

export async function auditSeller(s: Seller, emit: (e: Step) => void = () => {}) {
  try {
    emit({ step: "discover", seller: s.name, url: s.ensUrl ?? s.url, price: s.price, payTo: s.payTo, ensStatus: s.ensStatus, capability: s.capability, operator: s.operator });
    const weather = s.capability === "weather";
    const spot = weather ? await randomSpot() : undefined;
    const url = spot ? `${s.url}?lat=${spot.lat}&lon=${spot.lon}` : s.url;
    const p = await buy(url, { method: s.method, body: s.body });
    if (!p.payTx) {
      emit({ step: "unpaid", seller: s.name, status: p.status });
      return undefined; // nothing was paid, so nothing is recorded
    }
    emit({ step: "paid", seller: s.name, amount: p.amount ?? "0", payTo: p.payTo ?? "?", payTx: p.payTx, link: hashscanTx(p.payTx), ms: p.ms });
    let checks: CheckResult[];
    let got: AuditRecord["got"], refRec: AuditRecord["ref"];
    if (spot) {
      const ref = await referenceWeather(spot.lat, spot.lon, spot.stationId);
      emit({ step: "answer", seller: s.name, got: p.body, ref, spot });
      checks = gradeWeather(p.status, p.body as never, p.ms, ref, true);
      const b = (p.body ?? {}) as { temperatureC?: unknown; windKmh?: unknown };
      const num = (v: unknown) => (typeof v === "number" ? v : null);
      got = { t: num(b.temperatureC), w: num(b.windKmh) };
      refRec = { t: ref.temperatureC, w: ref.windKmh, src: ref.station ?? ref.source };
    } else {
      emit({ step: "answer", seller: s.name, got: summarize(p.body), expectKeys: p.expectKeys });
      checks = gradeGeneric(p.status, p.body, p.ms, true, p.expectKeys);
    }
    if (p.payTo && p.amount) checks.push(await chargedAsQuoted(p.payTx, p.payTo, p.amount, p.asset));
    const fails = checks.filter(c => !c.pass).map(c => c.name);
    emit({ step: "graded", seller: s.name, ok: fails.length === 0, checks });
    const rec: AuditRecord = {
      v: 1, seller: s.name, payTo: p.payTo ?? "?", payTx: p.payTx, amount: p.amount ?? "0", ok: fails.length === 0, fails, ms: p.ms, ts: new Date().toISOString(),
      ...(got ? { got } : {}), ...(refRec ? { ref: refRec } : {}),
    };
    const { topicSeq } = await publish(rec);
    emit({ step: "recorded", seller: s.name, seq: topicSeq, link: `https://hashscan.io/testnet/topic/${process.env.HCS_TOPIC_ID}` });
    return rec;
  } catch (e) {
    emit({ step: "error", seller: s.name, message: (e as Error).message });
    return undefined;
  }
}

/** A short, display-safe preview of any JSON answer (the full answer is not stored on HCS). */
function summarize(body: unknown): unknown {
  if (body === undefined || body === null || typeof body !== "object") return body;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body as Record<string, unknown>).slice(0, 6)) {
    out[k] = Array.isArray(v) ? `[${v.length} items]` : typeof v === "object" && v ? "{…}" : typeof v === "string" && v.length > 80 ? v.slice(0, 80) + "…" : v;
  }
  return out;
}
