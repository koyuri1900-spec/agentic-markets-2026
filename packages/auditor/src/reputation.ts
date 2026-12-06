// Reputation is recomputed from the public HCS records, so anyone can check it.
import type { AuditRecord } from "./hcs.js";
import { ENS_PARENT } from "./ens.js";

// The first audits (12/3) used the placeholder parent "agentmarket.eth" before the ENS name was registered.
export const canonical = (name: string) => name.replace(/\.agentmarket\.eth$/, `.${ENS_PARENT}`);

export const MIN_AUDITS = 4; // newcomers are not judged on too few audits ("probation")
export const OVERPRICED_FACTOR = 2; // real cost more than 2x the list price, or 2x the best seller of the same kind
// kept for older imports
export const MIN_AUDITS_TO_RETIRE = MIN_AUDITS;
export const RETIRE_BELOW = 1 / OVERPRICED_FACTOR;

export const RECENCY = 0.9; // each older audit counts 10% less, so a seller can recover (or decline)

export type Reputation = {
  seller: string; audits: number; passed: number;
  score: number; // recency-weighted (passed + 1) / (audits + 2): the chance the next answer is good
  status: "fair" | "overpriced" | "probation"; // the verdict: about cost, it removes nobody
  lossUsdc: number; // money buyers lost to bad answers
  priceUsdc: number; // the seller's own list price (latest audit)
  effectivePriceUsdc: number; // list price / score = what one GOOD answer really costs
};

export function computeReputation(records: AuditRecord[], capabilityOf: (seller: string) => string | undefined = () => undefined): Reputation[] {
  const by = new Map<string, AuditRecord[]>();
  for (const r of records) { const k = canonical(r.seller); by.set(k, [...(by.get(k) ?? []), r]); }
  return [...by.entries()].map(([seller, rs]) => {
    const passed = rs.filter(r => r.ok).length;
    let w = 0, wp = 0;
    rs.forEach((r, i) => { const wi = RECENCY ** (rs.length - 1 - i); w += wi; if (r.ok) wp += wi; });
    const score = (wp + 1) / (w + 2); // Laplace smoothing: unknown sellers start at 0.5
    // money lost = paid for a missing or wrong answer (a slow but correct answer is not lost money)
    const lossUsdc = rs.filter(r => !r.ok && r.fails.some(f => f !== "latency")).reduce((s, r) => s + Number(r.amount) / 1e6, 0);
    const paidRs = rs.filter(r => Number(r.amount) > 0);
    const priceUsdc = paidRs.length ? Number(paidRs[paidRs.length - 1]!.amount) / 1e6 : 0;
    const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
    return { seller, audits: rs.length, passed, score: Math.round(score * 1000) / 1000, status: "fair" as Reputation["status"], lossUsdc: r6(lossUsdc), priceUsdc: r6(priceUsdc), effectivePriceUsdc: r6(priceUsdc / score) };
  }).map((r, _i, all) => {
    // Verdict: compare the real cost with the list price and with the best seller of the same kind.
    if (r.audits < MIN_AUDITS) return { ...r, status: "probation" as const };
    const cap = capabilityOf(r.seller);
    const peers = all.filter(x => x.audits >= MIN_AUDITS && cap !== undefined && capabilityOf(x.seller) === cap);
    const best = Math.min(r.effectivePriceUsdc, ...peers.map(x => x.effectivePriceUsdc));
    // a seller nobody ever managed to buy from has no known price: judge it on the score alone
    const over = r.priceUsdc > 0 ? r.effectivePriceUsdc > OVERPRICED_FACTOR * Math.min(r.priceUsdc, best === r.effectivePriceUsdc ? Infinity : best) : r.score < 1 / OVERPRICED_FACTOR;
    return { ...r, status: over ? ("overpriced" as const) : ("fair" as const) };
  });
}
