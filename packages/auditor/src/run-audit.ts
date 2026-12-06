// Audit rounds from the command line: buy from every seller found in ENS, grade, publish on HCS,
// then write each seller's status back to ENS.
import { closeClient } from "./hcs.js";
import { loadSellers } from "./sellers.js";
import { auditSeller } from "./audit.js";
import { finishRound } from "./round.js";

const rounds = Number(process.argv[2] ?? 1);
const SELLERS = await loadSellers();
console.log(`sellers from ENS: ${SELLERS.map(s => s.name).join(", ")}`);
for (let i = 0; i < rounds; i++) {
  for (const s of SELLERS) {
    await auditSeller(s, e => {
      if (e.step === "graded") console.log(`${e.seller}: ${e.ok ? "PASS" : "FAIL " + e.checks.filter(c => !c.pass).map(c => c.name).join(",")}`);
      if (e.step === "recorded") console.log(`   HCS #${e.seq}`);
      if (e.step === "unpaid") console.log(`${e.seller}: no payment settled (status ${e.status})${e.unavailable ? "; seller unavailable, recorded as a failed audit (nothing paid)" : "; not recorded"}`);
      if (e.step === "error") console.log(`${e.seller}: error ${e.message}`);
    });
  }
}
const { reps, ensChanges, ledgerSeq } = await finishRound(SELLERS);
if (ledgerSeq) console.log(`books published on HCS #${ledgerSeq}`);
console.table(reps);
for (const c of ensChanges) console.log(`ENS ${c.seller}: ${c.from} -> ${c.to}${c.link ? "  " + c.link : ""}${c.error ? "  failed: " + c.error : ""}`);
closeClient();
