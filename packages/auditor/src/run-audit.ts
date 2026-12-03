// One audit round: buy from every known seller, grade the answers, publish the result on HCS.
import { hashscanTx } from "@am/shared";
import { SELLERS } from "./sellers.js";
import { buy } from "./pay.js";
import { gradeWeather, referenceWeather } from "./checks.js";
import { publish, closeClient, readRecords } from "./hcs.js";
import { computeReputation } from "./reputation.js";

const LAT = 35.73, LON = 140.83; // Choshi port
const rounds = Number(process.argv[2] ?? 1);

for (let i = 0; i < rounds; i++) {
  for (const s of SELLERS) {
    try {
      const p = await buy(`${s.url}?lat=${LAT}&lon=${LON}`);
      const ref = await referenceWeather(LAT, LON);
      const checks = gradeWeather(p.status, p.body as never, p.ms, ref, !!p.payTx);
      const fails = checks.filter(c => !c.pass).map(c => c.name);
      const rec = { v: 1 as const, seller: s.name, payTo: p.payTo ?? "?", payTx: p.payTx ?? "", amount: p.amount ?? "0", ok: fails.length === 0, fails, ms: p.ms, ts: new Date().toISOString() };
      if (!p.payTx) {
        console.log(`${s.name}: no payment settled (status ${p.status}); not recorded`);
        continue;
      }
      const { topicSeq } = await publish(rec);
      console.log(`${s.name}: ${rec.ok ? "PASS" : "FAIL " + fails.join(",")}  ${p.ms}ms  HCS #${topicSeq}  ${hashscanTx(p.payTx)}`);
      for (const c of checks) console.log(`   ${c.pass ? "ok " : "NG "} ${c.name}: ${c.detail}`);
    } catch (e) {
      console.log(`${s.name}: error ${(e as Error).message}`);
    }
  }
}
await new Promise(r => setTimeout(r, 6000)); // let the mirror node catch up
console.table(computeReputation(await readRecords()));
closeClient();
