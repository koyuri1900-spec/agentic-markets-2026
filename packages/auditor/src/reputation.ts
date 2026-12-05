// Reputation is recomputed from the public HCS records, so anyone can check it.
import type { AuditRecord } from "./hcs.js";
import { ENS_PARENT } from "./ens.js";

// The first audits (12/3) used the placeholder parent "agentmarket.eth" before the ENS name was registered.
export const canonical = (name: string) => name.replace(/\.agentmarket\.eth$/, `.${ENS_PARENT}`);

export const RETIRE_BELOW = 0.4; // sellers below this score are marked retired
export const MIN_AUDITS_TO_RETIRE = 4; // newcomers are not judged on too few audits

export const RECENCY = 0.9; // each older audit counts 10% less, so a seller can recover (or decline)

export type Reputation = {
  seller: string; audits: number; passed: number;
  score: number; // recency-weighted (passed + 1) / (audits + 2): the chance the next answer is good
  status: "active" | "probation" | "retired";
  lossUsdc: number; // money buyers lost to bad answers
  priceUsdc: number; // the seller's own list price (latest audit)
  effectivePriceUsdc: number; // list price / score = what one GOOD answer really costs
};

export function computeReputation(records: AuditRecord[]): Reputation[] {
  const by = new Map<string, AuditRecord[]>();
  for (const r of records) { const k = canonical(r.seller); by.set(k, [...(by.get(k) ?? []), r]); }
  return [...by.entries()].map(([seller, rs]) => {
    const passed = rs.filter(r => r.ok).length;
    let w = 0, wp = 0;
    rs.forEach((r, i) => { const wi = RECENCY ** (rs.length - 1 - i); w += wi; if (r.ok) wp += wi; });
    const score = (wp + 1) / (w + 2); // Laplace smoothing: unknown sellers start at 0.5
    const lossUsdc = rs.filter(r => !r.ok).reduce((s, r) => s + Number(r.amount) / 1e6, 0);
    const status = rs.length < MIN_AUDITS_TO_RETIRE ? "probation" : score < RETIRE_BELOW ? "retired" : "active";
    const priceUsdc = Number(rs[rs.length - 1]!.amount) / 1e6;
    const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
    return { seller, audits: rs.length, passed, score: Math.round(score * 1000) / 1000, status, lossUsdc: r6(lossUsdc), priceUsdc: r6(priceUsdc), effectivePriceUsdc: r6(priceUsdc / score) };
  });
}
