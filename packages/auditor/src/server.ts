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
import { readQuote } from "./pay.js";
import { USDC_TOKEN_ID } from "@am/shared";
import type { AuditRecord } from "./hcs.js";
import { finishRound } from "./round.js";

const PORT = Number(process.env.AUDITOR_PORT ?? 4200);
const PRICE = process.env.REPORT_PRICE ?? "$0.002";
const AUDIT_PRICE = process.env.AUDIT_PRICE ?? "$0.02";
const MAX_SELLER_PRICE = 15000; // USDC base units: we buy from the seller with part of the order fee and keep the rest
const payTo = need("HEDERA_AUDITOR_ACCOUNT_ID");
const topic = need("HCS_TOPIC_ID");

const resourceServer = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR_URL })).register(NETWORK, new ExactHederaScheme());
const app = express();
app.set("trust proxy", true); // behind the public tunnel: advertise https URLs in the 402 quote
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
// Free summary for the public page: status only; the detailed score and evidence are the paid report.
app.get("/page-data", async (_req, res) => {
  const sellers = await loadSellers();
  const reps = computeReputation(await readRecords(), n => sellers.find(s => s.name === n)?.capability);
  res.json({ topic, ledger: await buildLedger(), sellers: reps.map(({ seller, status, audits, passed, lossUsdc, priceUsdc, effectivePriceUsdc }) => ({ seller, status, audits, passed, lossUsdc, priceUsdc, effectivePriceUsdc })) });
});

app.get("/health", (_req, res) => res.set("Access-Control-Allow-Origin", "*").json({ ok: true, agent: "auditor", payTo, reportPrice: PRICE }));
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
    recent: records.slice(-12).reverse().map(r => ({ seq: r.seq, seller: canonical(r.seller), ok: r.ok, fails: r.fails, ms: r.ms, amount: r.amount, order: !!r.order, got: r.got ?? null, ref: r.ref ?? null, at: r.consensusAt, payment: r.payTx ? hashscanTx(r.payTx) : null })),
  });
});

const COOLDOWN_MS = Number(process.env.LIVE_COOLDOWN_SEC ?? 60) * 1000; // each round spends real testnet funds
let running = false, lastRun = 0;
// a daily cap, so a crawler or a stuck button cannot drain the auditor's testnet funds
const DAILY_CAP = Number(process.env.LIVE_DAILY_CAP ?? 40);
let day = "", roundsToday = 0;
app.get("/live/run", async (req, res) => {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const send = (e: Step | Record<string, unknown>) => res.write(`data: ${JSON.stringify(e)}

`);
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; roundsToday = 0; }
  if (roundsToday >= DAILY_CAP) { send({ step: "busy", waitSec: null, capped: true }); return res.end(); }
  if (running || Date.now() - lastRun < COOLDOWN_MS) {
    send({ step: "busy", waitSec: running ? null : Math.ceil((lastRun + COOLDOWN_MS - Date.now()) / 1000) });
    return res.end();
  }
  running = true; lastRun = Date.now(); roundsToday++;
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
    { "GET /audit": { accepts: [{ scheme: "exact", price: AUDIT_PRICE, network: NETWORK, payTo }], description: "Commissioned audit: the auditor buys from the x402 seller you name (Hedera testnet, up to 0.015 USDC), grades the answer, records it on HCS and returns the result. Query: url (https) or seller (ENS name), optional method, capability, body (JSON). Not charged if the seller cannot be audited.", mimeType: "application/json" },
      "GET /report": { accepts: [{ scheme: "exact", price: PRICE, network: NETWORK, payTo }], description: "Trust report on an x402 seller: score, status, money lost to bad answers, and paid-audit evidence on Hedera", mimeType: "application/json" } },
    resourceServer,
  ),
);
app.get("/report", async (req, res) => {
  const seller = String(req.query.seller ?? "");
  const records = (await readRecords()).filter(r => canonical(r.seller) === canonical(seller));
  // 4xx answers are not settled by x402, so nobody pays for a report about a seller we never audited
  if (!records.length) return res.status(404).json({ seller, error: "no audits of this seller yet: order one at /audit", directory: "/sellers" });
  const sellers = await loadSellers();
  const capOf = (n: string) => sellers.find(s => s.name === n)?.capability;
  const rep = computeReputation(await readRecords(), capOf).find(r => r.seller === canonical(seller))!;
  res.json({
    ...rep,
    recommendation: rep.status === "overpriced" ? `overpriced: one good answer really costs ${rep.effectivePriceUsdc} USDC (list ${rep.priceUsdc})` : rep.status === "probation" ? "few audits so far: use with caution" : "fair: real cost close to the list price",
    recent: records.slice(-5).map(r => ({ ok: r.ok, fails: r.fails, ms: r.ms, paid: r.amount, payment: r.payTx ? hashscanTx(r.payTx) : null, hcsSeq: r.seq })),
    evidence: `https://hashscan.io/testnet/topic/${topic}`,
  });
});

// Commissioned audit (the main paid product). Another agent pays AUDIT_PRICE and names a seller; the auditor
// subcontracts the purchase to that seller, grades it, publishes the record and keeps the difference.
// Any refusal below answers 4xx, and x402 does not settle a payment for a 4xx answer, so the caller is not charged.
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|\[?f[cd])/i;
app.get("/audit", async (req, res) => {
  const sellers = await loadSellers();
  const byName = req.query.seller ? sellers.find(s => canonical(s.name) === canonical(String(req.query.seller))) : undefined;
  if (req.query.seller && !byName) return res.status(404).json({ error: "seller not found in the ENS directory", directory: "/sellers" });
  let target = byName;
  if (!target) {
    let u: URL;
    try { u = new URL(String(req.query.url ?? "")); } catch { return res.status(400).json({ error: "give ?url=https://... (an x402 endpoint) or ?seller=<ens name>" }); }
    if (u.protocol !== "https:" || PRIVATE_HOST.test(u.hostname)) return res.status(400).json({ error: "only public https endpoints can be audited" });
    let body: unknown;
    if (req.query.body) { try { body = JSON.parse(String(req.query.body)); } catch { return res.status(400).json({ error: "body must be JSON" }); } }
    const method = String(req.query.method ?? "GET").toUpperCase() === "POST" ? "POST" : "GET";
    target = { id: "order", name: `${u.host}${u.pathname}`, capability: String(req.query.capability ?? "other"), url: u.toString(), method, body };
  }
  // Check the seller's own price quote before buying: Hedera testnet USDC, and no more than we can pay.
  let q;
  try { q = await readQuote(target.capability === "weather" ? `${target.url}?lat=35.7&lon=140.8` : target.url, { method: target.method, body: target.body }); } catch { q = { status: 0 }; }
  if (q.status !== 402 || !q.accept) {
    return res.status(422).json({ error: q.status === 402 ? "the seller does not accept Hedera testnet" : `the seller did not answer with an x402 price quote (HTTP ${q.status})`, charged: false });
  }
  if (q.accept.asset !== USDC_TOKEN_ID || Number(q.accept.amount) > MAX_SELLER_PRICE) {
    return res.status(422).json({ error: `the seller asks ${q.accept.amount} of ${q.accept.asset}; this order covers at most ${MAX_SELLER_PRICE} USDC base units`, charged: false });
  }
  const steps: Step[] = [];
  const rec = (await auditSeller(target, e => steps.push(e), { order: true })) as AuditRecord | undefined;
  if (!rec) return res.status(502).json({ error: "the audit could not be completed", steps, charged: false });
  const graded = steps.find(e => e.step === "graded") as Extract<Step, { step: "graded" }> | undefined;
  const recorded = steps.find(e => e.step === "recorded") as Extract<Step, { step: "recorded" }> | undefined;
  await new Promise(r => setTimeout(r, 5000)); // let the mirror node catch up with the new HCS message
  const rep = computeReputation(await readRecords(undefined, undefined, true), n => (n === target!.name ? target!.capability : sellers.find(s => s.name === n)?.capability)).find(r => r.seller === canonical(target!.name));
  res.json({
    seller: target.name, url: target.url, ok: rec.ok, fails: rec.fails, checks: graded?.checks ?? [{ name: "available", pass: false, detail: "seller unreachable" }],
    paidToSeller: rec.amount, payment: rec.payTx ? hashscanTx(rec.payTx) : null, hcsSeq: recorded?.seq ?? null, evidence: `https://hashscan.io/testnet/topic/${topic}`,
    reputation: rep ?? null,
  });
});

app.listen(PORT, () => console.log(`auditor shop on http://localhost:${PORT}  payTo=${payTo} report=${PRICE}`));
