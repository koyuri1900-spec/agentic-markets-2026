// After a round: recompute reputation from HCS and write changed statuses back to ENS.
import { readRecords } from "./hcs.js";
import { computeReputation } from "./reputation.js";
import { writeStatus } from "./ens.js";
import type { Seller } from "./sellers.js";

export type EnsChange = { seller: string; from: string; to: string; score: number; link?: string; error?: string };

export async function finishRound(sellers: Seller[], waitMs = 6000) {
  await new Promise(r => setTimeout(r, waitMs)); // let the mirror node catch up
  const reps = computeReputation(await readRecords(undefined, undefined, true));
  const ensChanges: EnsChange[] = [];
  if (process.env.ENS_WRITE !== "0") {
    for (const s of sellers) {
      const r = reps.find(x => x.seller === s.name);
      if (!r || r.status === s.ensStatus) continue;
      const c: EnsChange = { seller: s.name, from: s.ensStatus || "-", to: r.status, score: r.score };
      try {
        c.link = `https://sepolia.etherscan.io/tx/${await writeStatus(s.name, r.status, r.score, r.effectivePriceUsdc)}`;
        s.ensStatus = r.status;
      } catch (e) {
        c.error = (e as Error).message;
      }
      ensChanges.push(c);
    }
  }
  return { reps, ensChanges };
}
