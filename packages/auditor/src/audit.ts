// One audit of one seller, step by step. Used by the command-line round (run-audit.ts)
// and by the live page (server.ts), which streams every step to the browser.
import { hashscanTx } from "@am/shared";
import type { Seller } from "./sellers.js";
import { buy } from "./pay.js";
import { gradeWeather, referenceWeather, type CheckResult, type Reference } from "./checks.js";
import { publish, type AuditRecord } from "./hcs.js";

export const SPOT = { lat: 35.73, lon: 140.83, name: "Choshi port" };

export type Step =
  | { step: "discover"; seller: string; url: string; price?: string; payTo?: string; ensStatus?: string }
  | { step: "paid"; seller: string; amount: string; payTo: string; payTx: string; link: string; ms: number }
  | { step: "unpaid"; seller: string; status: number }
  | { step: "answer"; seller: string; got: unknown; ref: Reference }
  | { step: "graded"; seller: string; ok: boolean; checks: CheckResult[] }
  | { step: "recorded"; seller: string; seq: string; link: string }
  | { step: "error"; seller: string; message: string };

export async function auditSeller(s: Seller, emit: (e: Step) => void = () => {}) {
  try {
    emit({ step: "discover", seller: s.name, url: s.ensUrl ?? s.url, price: s.price, payTo: s.payTo, ensStatus: s.ensStatus });
    const p = await buy(`${s.url}?lat=${SPOT.lat}&lon=${SPOT.lon}`);
    if (!p.payTx) {
      emit({ step: "unpaid", seller: s.name, status: p.status });
      return undefined; // nothing was paid, so nothing is recorded
    }
    emit({ step: "paid", seller: s.name, amount: p.amount ?? "0", payTo: p.payTo ?? "?", payTx: p.payTx, link: hashscanTx(p.payTx), ms: p.ms });
    const ref = await referenceWeather(SPOT.lat, SPOT.lon);
    emit({ step: "answer", seller: s.name, got: p.body, ref });
    const checks = gradeWeather(p.status, p.body as never, p.ms, ref, true);
    const fails = checks.filter(c => !c.pass).map(c => c.name);
    emit({ step: "graded", seller: s.name, ok: fails.length === 0, checks });
    const b = (p.body ?? {}) as { temperatureC?: unknown; windKmh?: unknown };
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    const rec: AuditRecord = {
      v: 1, seller: s.name, payTo: p.payTo ?? "?", payTx: p.payTx, amount: p.amount ?? "0", ok: fails.length === 0, fails, ms: p.ms, ts: new Date().toISOString(),
      got: { t: num(b.temperatureC), w: num(b.windKmh) }, ref: { t: ref.temperatureC, w: ref.windKmh, src: ref.station ?? ref.source },
    };
    const { topicSeq } = await publish(rec);
    emit({ step: "recorded", seller: s.name, seq: topicSeq, link: `https://hashscan.io/testnet/topic/${process.env.HCS_TOPIC_ID}` });
    return rec;
  } catch (e) {
    emit({ step: "error", seller: s.name, message: (e as Error).message });
    return undefined;
  }
}
