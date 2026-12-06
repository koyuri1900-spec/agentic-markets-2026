// One audit of one seller, step by step. Used by the command-line round (run-audit.ts)
// and by the live page (server.ts), which streams every step to the browser.
import { hashscanTx } from "@am/shared";
import type { Seller } from "./sellers.js";
import { buy } from "./pay.js";
import { gradeWeather, gradeGeneric, chargedAsQuoted, referenceWeather, randomSpot, type Spot, type CheckResult, type Reference } from "./checks.js";
import { publish, type AuditRecord } from "./hcs.js";

/** Where weather sellers are asked about: a new random JMA station for every audit (see randomSpot). */
export const SPOT = { mode: "random", name: "a random JMA AMeDAS station in Japan, new for every audit" };

/** Known test questions, rotated so the auditor does not always ask the same thing. The answer must
 *  mention one of the expected words; this catches sellers that return filler or an unrelated answer. */
const TEST_QUESTIONS: Record<string, { body: unknown; expect: string[] }[]> = {
  search: [
    { body: { query: "how does the hedera exact scheme fee payer work", k: 3 }, expect: ["fee"] },
    { body: { query: "what does an HTTP 402 payment required response contain in x402", k: 3 }, expect: ["402", "payment"] },
    { body: { query: "how do I associate a token with a hedera account", k: 3 }, expect: ["associat"] },
  ],
};

export type Step =
  | { step: "discover"; seller: string; url: string; price?: string; payTo?: string; ensStatus?: string; capability?: string; operator?: string }
  | { step: "paid"; seller: string; amount: string; payTo: string; payTx: string; link: string; ms: number }
  | { step: "unpaid"; seller: string; status: number; unavailable?: boolean }
  | { step: "answer"; seller: string; got: unknown; ref?: Reference; expectKeys?: string[]; spot?: Spot }
  | { step: "graded"; seller: string; ok: boolean; checks: CheckResult[] }
  | { step: "recorded"; seller: string; seq: string; link: string }
  | { step: "error"; seller: string; message: string };

export async function auditSeller(s: Seller, emit: (e: Step) => void = () => {}, opts: { order?: boolean; expect?: string[] } = {}) {
  try {
    emit({ step: "discover", seller: s.name, url: s.ensUrl ?? s.url, price: s.price, payTo: s.payTo, ensStatus: s.ensStatus, capability: s.capability, operator: s.operator });
    const weather = s.capability === "weather";
    const spot = weather ? await randomSpot() : undefined;
    const url = spot ? `${s.url}?lat=${spot.lat}&lon=${spot.lon}` : s.url;
    const tests = TEST_QUESTIONS[s.capability];
    // an order may bring its own known answer (?expect=...): then the caller's request body is used as is
    const test = opts.expect?.length ? { body: s.body, expect: opts.expect } : tests ? tests[Math.floor(Math.random() * tests.length)] : undefined;
    let p: Awaited<ReturnType<typeof buy>>;
    try {
      p = await buy(url, { method: s.method, body: test?.body ?? s.body });
    } catch (e) {
      p = { status: 0, body: undefined, ms: 0, quoteStatus: 0 }; // could not even reach the seller
    }
    if (!p.payTx) {
      // No price quote or a server error: a buyer could not get an answer at all. Nothing was paid, but the
      // outage is still recorded (without a payment id), so a seller that is down loses score.
      const down = p.quoteStatus === 0 || (p.quoteStatus ?? 0) >= 500 || p.status >= 500;
      emit({ step: "unpaid", seller: s.name, status: p.status, unavailable: down });
      if (!down) return undefined;
      const rec: AuditRecord = { v: 1, seller: s.name, payTo: s.payTo ?? "?", payTx: "", amount: "0", ok: false, fails: ["available"], ms: p.ms, ts: new Date().toISOString(), kind: "unavailable", ...(opts.order ? { order: true } : {}) };
      const { topicSeq } = await publish(rec);
      emit({ step: "recorded", seller: s.name, seq: topicSeq, link: `https://hashscan.io/testnet/topic/${process.env.HCS_TOPIC_ID}` });
      return rec;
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
      checks = gradeGeneric(p.status, p.body, p.ms, true, p.expectKeys, p.maxTimeoutSeconds, test?.expect);
    }
    if (p.payTo && p.amount) checks.push(await chargedAsQuoted(p.payTx, p.payTo, p.amount, p.asset));
    if (s.payTo || s.price) {
      // ENS is the seller's published identity: the quote must pay the account and ask the price listed there
      const listed = s.price ? Math.round(parseFloat(s.price) * 1e6) : undefined;
      const payOk = !s.payTo || s.payTo === p.payTo, priceOk = listed === undefined || Number.isNaN(listed) || String(listed) === String(p.amount);
      checks.push({ name: "matches ENS", pass: payOk && priceOk, detail: payOk && priceOk ? `pays ${p.payTo} at ${p.amount} as listed in ENS` : `ENS lists ${s.payTo ?? "?"} at ${s.price ?? "?"}, quote asked ${p.amount} to ${p.payTo}` });
    }
    const fails = checks.filter(c => !c.pass).map(c => c.name);
    emit({ step: "graded", seller: s.name, ok: fails.length === 0, checks });
    const rec: AuditRecord = {
      v: 1, seller: s.name, payTo: p.payTo ?? "?", payTx: p.payTx, amount: p.amount ?? "0", ok: fails.length === 0, fails, ms: p.ms, ts: new Date().toISOString(),
      ...(got ? { got } : {}), ...(refRec ? { ref: refRec } : {}), ...(opts.order ? { order: true } : {}),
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
