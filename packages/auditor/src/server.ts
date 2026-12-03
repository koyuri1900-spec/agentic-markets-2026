// The auditor's shop: sells trust reports about sellers via x402, and publishes its ledger for free.
import { fileURLToPath } from "node:url";
import express from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { FACILITATOR_URL, NETWORK, hashscanTx, need } from "@am/shared";
import { readRecords } from "./hcs.js";
import { computeReputation, canonical, RETIRE_BELOW, MIN_AUDITS_TO_RETIRE } from "./reputation.js";
import { LIMITS } from "./checks.js";
import { buildLedger } from "./ledger.js";
import { loadSellers } from "./sellers.js";

const PORT = Number(process.env.AUDITOR_PORT ?? 4200);
const PRICE = process.env.REPORT_PRICE ?? "$0.002";
const payTo = need("HEDERA_AUDITOR_ACCOUNT_ID");
const topic = need("HCS_TOPIC_ID");

const resourceServer = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR_URL })).register(NETWORK, new ExactHederaScheme());
const app = express();
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
// Free summary for the public page: status only; the detailed score and evidence are the paid report.
app.get("/page-data", async (_req, res) => {
  const reps = computeReputation(await readRecords());
  res.json({ topic, ledger: await buildLedger(), sellers: reps.map(({ seller, status, audits, passed, lossUsdc }) => ({ seller, status, audits, passed, lossUsdc })) });
});

app.get("/health", (_req, res) => res.json({ ok: true, agent: "auditor", payTo, reportPrice: PRICE }));
// Free: which sellers are covered (names only). The scores themselves are the paid product.
app.get("/sellers", async (_req, res) => res.json({ sellers: (await loadSellers()).map(s => ({ name: s.name, capability: s.capability })), report: `/report?seller=<name>`, price: PRICE, network: NETWORK }));
// Free: full transparency of the auditor's own economics and its public evidence trail.
app.get("/ledger", async (_req, res) => res.json(await buildLedger()));
app.get("/method", (_req, res) => res.json({ hcsTopic: topic, score: "(passed + 1) / (audits + 2)", retireBelow: RETIRE_BELOW, minAuditsToRetire: MIN_AUDITS_TO_RETIRE, limits: LIMITS, trust: "only HCS messages paid by the auditor account are counted; every record carries the x402 payment transaction id" }));

app.use(
  paymentMiddleware(
    { "GET /report": { accepts: [{ scheme: "exact", price: PRICE, network: NETWORK, payTo }], description: "Trust report on an x402 seller: score, status, money lost to bad answers, and paid-audit evidence on Hedera", mimeType: "application/json" } },
    resourceServer,
  ),
);
app.get("/report", async (req, res) => {
  const seller = String(req.query.seller ?? "");
  const records = (await readRecords()).filter(r => canonical(r.seller) === seller);
  if (!records.length) return res.json({ seller, status: "unknown", note: "no paid audits yet" });
  const [rep] = computeReputation(records);
  res.json({
    ...rep,
    recommendation: rep.status === "retired" ? "avoid" : rep.status === "probation" ? "use with caution (few audits)" : "ok to buy",
    recent: records.slice(-5).map(r => ({ ok: r.ok, fails: r.fails, ms: r.ms, paid: r.amount, payment: hashscanTx(r.payTx), hcsSeq: r.seq })),
    evidence: `https://hashscan.io/testnet/topic/${topic}`,
  });
});

app.listen(PORT, () => console.log(`auditor shop on http://localhost:${PORT}  payTo=${payTo} report=${PRICE}`));
