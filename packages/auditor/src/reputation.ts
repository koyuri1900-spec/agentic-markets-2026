// Reputation is recomputed from the public HCS records, so anyone can check it.
import type { AuditRecord } from "./hcs.js";

export const RETIRE_BELOW = 0.4; // sellers below this score are marked retired
export const MIN_AUDITS_TO_RETIRE = 4; // newcomers are not judged on too few audits

export type Reputation = { seller: string; audits: number; passed: number; score: number; status: "active" | "probation" | "retired"; lossUsdc: number };

export function computeReputation(records: AuditRecord[]): Reputation[] {
  const by = new Map<string, AuditRecord[]>();
  for (const r of records) by.set(r.seller, [...(by.get(r.seller) ?? []), r]);
  return [...by.entries()].map(([seller, rs]) => {
    const passed = rs.filter(r => r.ok).length;
    const score = (passed + 1) / (rs.length + 2); // Laplace smoothing: unknown sellers start at 0.5
    const lossUsdc = rs.filter(r => !r.ok).reduce((s, r) => s + Number(r.amount) / 1e6, 0); // money paid for bad answers
    const status = rs.length < MIN_AUDITS_TO_RETIRE ? "probation" : score < RETIRE_BELOW ? "retired" : "active";
    return { seller, audits: rs.length, passed, score: Math.round(score * 1000) / 1000, status, lossUsdc: Math.round(lossUsdc * 1e6) / 1e6 };
  });
}
