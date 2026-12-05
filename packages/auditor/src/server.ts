// The auditor's shop: sells trust reports about sellers via x402, and publishes its ledger for free.
import { fileURLToPath } from "node:url";
import express from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { FACILITATOR_URL, NETWORK, hashscanTx, need } from "@am/shared";
import { readRecords } from "./hcs.js";
import { computeReputation, canonical, MIN_AUDITS_TO_RETIRE } from "./reputation.js";
import { LIMITS } from "./checks.js";
import { buildLedger } from "./ledger.js";
import { loadSellers } from "./sellers.js";
import { auditSeller, SPOT, type Step } from "./audit.js";
import { finishRound } from "./round.js";

const PORT = Number(process.env.AUDITOR_PORT ?? 4200);
const PRICE = process.env.REPORT_PRICE ?? "$0.002";
const payTo = need("HEDERA_AUDITOR_ACCOUNT_ID");
const topic = need("HCS_TOPIC_ID");

const resourceServer = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR_URL })).register(NETWORK, new ExactHederaScheme());
const app = express();
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
// Free summary for the public page: status only; the detailed score and evidence are the paid report.
app.get("/page-data", async (_req, res) => {
  const sellers = await loadSellers();
  const reps = computeReputation(await readRecords(), n => sellers.find(s => s.name === n)?.capability);
  res.json({ topic, ledger: await buildLedger(), sellers: reps.map(({ seller, status, audits, passed, lossUsdc, priceUsdc, effectivePriceUsdc }) => ({ seller, status, audits, passed, lossUsdc, priceUsdc, effectivePriceUsdc })) });
});

app.get("/health", (_req, res) => res.json({ ok: true, agent: "auditor", payTo, reportPrice: PRICE }));
// Free: which sellers are covered (names only). The scores themselves are the paid product.
app.get("/sellers", async (_req, res) => res.json({ sellers: (await loadSellers()).map(s => ({ name: s.name, capability: s.capability })), report: `/report?seller=<name>`, price: PRICE, network: NETWORK }));
// Free: full transparency of the auditor's own economics and its public evidence trail.
app.get("/ledger", async (_req, res) => res.json(await buildLedger()));
app.get("/method", (_req, res) => res.json({ hcsTopic: topic, score: "recency-weighted (passed + 1) / (audits + 2); each older audit weighs 0.9x", effectivePrice: "list price / score = cost of one good answer", verdict: "overpriced if real cost > 2x list price or > 2x the best seller of the same kind; probation under 4 audits", minAudits: MIN_AUDITS_TO_RETIRE, limits: LIMITS, trust: "only HCS messages paid by the auditor account are counted; every record carries the x402 payment transaction id" }));

// Live view (free to watch): the latest sellers and audits, and a button that runs one audit round
// while streaming every step (discover in ENS -> pay -> compare -> grade -> HCS -> ENS) to the browser.
app.get("/live/state", async (_req, res) => {
  const [sellers, records] = await Promise.all([loadSellers(), readRecords()]);
  const reps = computeReputation(records, n => sellers.find(s => s.name === n)?.capability);
  res.json({
    spot: SPOT, topic, cooldownSec: Math.max(0, Math.ceil((lastRun + COOLDOWN_MS - Date.now()) / 1000)), running,
    sellers: sellers.map(s => ({ ...s, rep: reps.find(r => r.seller === s.name) ?? null })),
    recent: records.slice(-12).reverse().map(r => ({ seq: r.seq, seller: canonical(r.seller), ok: r.ok, fails: r.fails, ms: r.ms, amount: r.amount, got: r.got ?? null, ref: r.ref ?? null, at: r.consensusAt, payment: hashscanTx(r.payTx) })),
  });
});

const COOLDOWN_MS = Number(process.env.LIVE_COOLDOWN_SEC ?? 60) * 1000; // each round spends real testnet funds
let running = false, lastRun = 0;
app.get("/live/run", async (req, res) => {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const send = (e: Step | Record<string, unknown>) => res.write(`data: ${JSON.stringify(e)}

`);
  if (running || Date.now() - lastRun < COOLDOWN_MS) {
    send({ step: "busy", waitSec: running ? null : Math.ceil((lastRun + COOLDOWN_MS - Date.now()) / 1000) });
    return res.end();
  }
  running = true; lastRun = Date.now();
  try {
    const sellers = await loadSellers();
    send({ step: "start", sellers: sellers.map(s => s.name), spot: SPOT });
    for (const s of sellers) await auditSeller(s, send);
    send({ step: "scoring" });
    const { reps, ensChanges } = await finishRound(sellers);
    send({ step: "scores", reps, ensChanges });
  } catch (e) {
    send({ step: "error", seller: "-", message: (e as Error).message });
  } finally {
    running = false;
    send({ step: "done" });
    res.end();
  }
});

app.use(
  paymentMiddleware(
    { "GET /report": { accepts: [{ scheme: "exact", price: PRICE, network: NETWORK, payTo }], description: "Trust report on an x402 seller: score, status, money lost to bad answers, and paid-audit evidence on Hedera", mimeType: "application/json" } },
    resourceServer,
  ),
);
app.get("/report", async (req, res) => {
  const seller = String(req.query.seller ?? "");
  const records = (await readRecords()).filter(r => canonical(r.seller) === canonical(seller));
  if (!records.length) return res.json({ seller, status: "unknown", note: "no paid audits yet" });
  const sellers = await loadSellers();
  const capOf = (n: string) => sellers.find(s => s.name === n)?.capability;
  const rep = computeReputation(await readRecords(), capOf).find(r => r.seller === canonical(seller))!;
  res.json({
    ...rep,
    recommendation: rep.status === "overpriced" ? `overpriced: one good answer really costs ${rep.effectivePriceUsdc} USDC (list ${rep.priceUsdc})` : rep.status === "probation" ? "few audits so far: use with caution" : "fair: real cost close to the list price",
    recent: records.slice(-5).map(r => ({ ok: r.ok, fails: r.fails, ms: r.ms, paid: r.amount, payment: hashscanTx(r.payTx), hcsSeq: r.seq })),
    evidence: `https://hashscan.io/testnet/topic/${topic}`,
  });
});

app.listen(PORT, () => console.log(`auditor shop on http://localhost:${PORT}  payTo=${payTo} report=${PRICE}`));
