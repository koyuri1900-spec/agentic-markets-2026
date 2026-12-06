// After a round: recompute reputation from HCS and write changed statuses back to ENS.
import { readRecords, publish } from "./hcs.js";
import { buildLedger } from "./ledger.js";
import { computeReputation } from "./reputation.js";
import { writeVerdict } from "./ens.js";
import type { Seller } from "./sellers.js";

export type EnsChange = { seller: string; from: string; to: string; score: number; link?: string; error?: string };

export async function finishRound(sellers: Seller[], waitMs = 6000) {
  await new Promise(r => setTimeout(r, waitMs)); // let the mirror node catch up
  const capOf = (n: string) => sellers.find(s => s.name === n)?.capability;
  const reps = computeReputation(await readRecords(undefined, undefined, true), capOf);
  const ensChanges: EnsChange[] = [];
  if (process.env.ENS_WRITE !== "0") {
    for (const s of sellers) {
      const r = reps.find(x => x.seller === s.name);
      if (!r) continue;
      const stale = s.ensScore === undefined || Math.abs(Number(s.ensScore) - r.score) >= 0.005;
      if (r.status === s.ensStatus && !stale) continue;
      const c: EnsChange = { seller: s.name, from: s.ensStatus || "-", to: r.status, score: r.score };
      try {
        c.link = `https://sepolia.etherscan.io/tx/${await writeVerdict(s.name, r.status, r.score, r.effectivePriceUsdc)}`;
        s.ensStatus = r.status;
        s.ensScore = String(r.score);
      } catch (e) {
        c.error = (e as Error).message;
      }
      ensChanges.push(c);
    }
  }
  // Publish the auditor's books on HCS too, so its profit and loss is part of the public record.
  let ledgerSeq: string | undefined;
  try {
    const l = (await buildLedger(true)).summary;
    ({ topicSeq: ledgerSeq } = await publish({ v: 1, kind: "ledger", account: process.env.HEDERA_AUDITOR_ACCOUNT_ID!, revenueExternalUsdc: l.revenueExternalUsdc, auditPurchasesUsdc: l.auditPurchasesUsdc, networkFeesHbar: l.networkFeesHbar, ownFundingUsdc: l.ownFundingUsdc, ts: new Date().toISOString() }));
  } catch { /* the books are also always available at /ledger */ }
  return { reps, ensChanges, ledgerSeq };
}
