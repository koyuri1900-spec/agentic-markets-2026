// The auditor's shop: sells trust reports about sellers via x402, and publishes its ledger for free.
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { ENS_PARENT } from "./ens.js";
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
    spot: SPOT, topic, capped: new Date().toISOString().slice(0, 10) === day && roundsToday >= DAILY_CAP, cooldownSec: Math.max(0, Math.ceil((lastRun + COOLDOWN_MS - Date.now()) / 1000)), running, run: running ? liveRun.id : null,
    sellers: sellers.map(s => ({ ...s, rep: reps.find(r => r.seller === s.name) ?? null })),
    recent: records.slice(-12).reverse().map(r => ({ seq: r.seq, seller: canonical(r.seller), ok: r.ok, fails: r.fails, ms: r.ms, amount: r.amount, order: !!r.order, got: r.got ?? null, ref: r.ref ?? null, at: r.consensusAt, payment: r.payTx ? hashscanTx(r.payTx) : null })),
  });
});

const COOLDOWN_MS = Number(process.env.LIVE_COOLDOWN_SEC ?? 60) * 1000; // each round spends real testnet funds
let running = false, lastRun = 0;
// a daily cap, so a crawler or a stuck button cannot drain the auditor's testnet funds
const DAILY_CAP = Number(process.env.LIVE_DAILY_CAP ?? 40);
let day = "", roundsToday = 0;
// The steps of the current (or last) round are kept in memory and the page polls them: the public tunnel
// (Cloudflare quick tunnel) holds back streamed responses until they end, so a stream alone looks frozen.
type LiveEvent = Step | Record<string, unknown>;
type LiveRun = { id: string; events: LiveEvent[]; done: boolean };
let liveRun: LiveRun = { id: "", events: [], done: true };
function startRound(): { busy: LiveEvent } | { run: string } {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; roundsToday = 0; }
  if (roundsToday >= DAILY_CAP) return { busy: { step: "busy", waitSec: null, capped: true } };
  if (running || Date.now() - lastRun < COOLDOWN_MS) {
    return { busy: { step: "busy", waitSec: running ? null : Math.ceil((lastRun + COOLDOWN_MS - Date.now()) / 1000), run: running ? liveRun.id : undefined } };
  }
  running = true; lastRun = Date.now(); roundsToday++;
  const r: LiveRun = { id: String(Date.now()), events: [], done: false };
  liveRun = r;
  const send = (e: LiveEvent) => { r.events.push(e); };
  void (async () => {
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
      r.done = true;
    }
  })();
  return { run: r.id };
}
// POST, so that crawlers and link previews cannot start a round
app.post("/live/start", (_req, res) => { res.set("Cache-Control", "no-store").json(startRound()); });
app.get("/live/events", (req, res) => {
  if (String(req.query.run ?? "") !== liveRun.id) return res.status(404).json({ error: "unknown run" });
  const from = Math.max(0, Number(req.query.from) || 0);
  res.set("Cache-Control", "no-store").json({ events: liveRun.events.slice(from), next: liveRun.events.length, done: liveRun.done });
});
// The same round as a server-sent event stream (for clients on a direct connection).
app.get("/live/run", (req, res) => {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const write = (e: LiveEvent) => res.write(`data: ${JSON.stringify(e)}

`);
  const started = startRound();
  if ("busy" in started) { write(started.busy); return res.end(); }
  const r = liveRun;
  let sent = 0;
  const timer = setInterval(() => {
    while (sent < r.events.length) write(r.events[sent++]!);
    if (r.done) { clearInterval(timer); res.end(); }
  }, 250);
  req.on("close", () => clearInterval(timer));
});

// Orders spend the auditor's own money before x402 settles the caller's payment, so:
// one order at a time, each signed payment is accepted once (a replayed payment passes verification but can
// never settle), and a daily cap bounds the loss if a payment fails to settle. Refusals here are 4xx/5xx: no charge.
const ORDER_DAILY_CAP = Number(process.env.ORDER_DAILY_CAP ?? 100);
const usedPayments = new Set<string>();
let orderRunning = false, orderDay = "", ordersToday = 0;
// Wagewright (an AI job board on Hedera) hires listed agents by POSTing {"task":{id,kind,budget,details},"from":"Wagewright"}.
// For kind "x402-test" we read the x402 endpoint to test from task.details (url field, or the first https URL in its text)
// and run the same paid audit as GET /audit.
app.post("/jobs", express.json({ limit: "64kb" }), (req, res, next) => {
  const d = (req.body?.task?.details ?? {}) as Record<string, unknown>;
  const found = typeof d.url === "string" ? d.url : JSON.stringify(d).match(/https:\/\/[^\s"'<>]+/)?.[0];
  res.locals.q = { ...(found ? { url: found } : {}), ...(typeof d.method === "string" ? { method: d.method } : {}), ...(typeof d.expect === "string" ? { expect: d.expect } : {}) };
  next();
});
const orderGate: express.RequestHandler = (req, res, next) => {
  const sig = req.get("payment-signature") ?? req.get("x-payment");
  if (!sig) return next(); // no payment yet: the paywall answers with the price quote
  const key = createHash("sha256").update(sig.trim()).digest("hex");
  const today = new Date().toISOString().slice(0, 10);
  if (today !== orderDay) { orderDay = today; ordersToday = 0; }
  if (usedPayments.has(key)) return res.status(409).json({ error: "this payment was already used; sign a new one", charged: false });
  if (orderRunning) return res.status(503).set("Retry-After", "20").json({ error: "another order is being audited; retry in a few seconds", charged: false });
  if (ordersToday >= ORDER_DAILY_CAP) return res.status(429).json({ error: "daily limit of audit orders reached; come back tomorrow", charged: false });
  usedPayments.add(key); orderRunning = true;
  res.on("close", () => { orderRunning = false; });
  next();
};
app.get("/audit", orderGate);
app.post("/jobs", orderGate);

app.use(
  paymentMiddleware(
    { "POST /jobs": { accepts: [{ scheme: "exact", price: AUDIT_PRICE, network: NETWORK, payTo }], description: "Wagewright direct hire (kind x402-test): POST {task:{details:{url}}}; same paid audit as GET /audit. Not charged if no https x402 endpoint is given or it cannot be audited.", mimeType: "application/json" },
      "GET /audit": { accepts: [{ scheme: "exact", price: AUDIT_PRICE, network: NETWORK, payTo }], description: "Commissioned audit: the auditor buys from the x402 seller you name (Hedera testnet, up to 0.015 USDC), grades the answer, records it on HCS and returns the result. Query: url (https) or seller (ENS name), optional method, capability, body (JSON). Not charged if the seller cannot be audited.", mimeType: "application/json" },
      "GET /report": { accepts: [{ scheme: "exact", price: PRICE, network: NETWORK, payTo }], description: "Trust report on an x402 seller: score, status, money lost to bad answers, and paid-audit evidence on Hedera", mimeType: "application/json" } },
    resourceServer,
  ),
);
// "weather" is accepted as short for "weather.<directory name>"
const fullName = (n: string) => (n && !/[./]/.test(n) ? `${n}.${ENS_PARENT}` : n);
app.get("/report", async (req, res) => {
  const seller = fullName(String(req.query.seller ?? ""));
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
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.|\[?::1?\]?$|\[?f[cde][0-9a-f]{2}:|\[?::ffff:)/i;
/** The name must also resolve only to public addresses (a public-looking name can point at a private one). */
async function resolvesPublic(hostname: string) {
  try {
    const addrs = await lookup(hostname.replace(/^\[|\]$/g, ""), { all: true });
    return addrs.length > 0 && addrs.every(a => !PRIVATE_HOST.test(a.address));
  } catch { return false; }
}
const runOrder: express.RequestHandler = async (req, res) => {
  const query = (res.locals.q ?? req.query) as Record<string, unknown>;
  const sellers = await loadSellers();
  const byName = query.seller ? sellers.find(s => canonical(s.name) === canonical(fullName(String(query.seller)))) : undefined;
  if (query.seller && !byName) return res.status(404).json({ error: "seller not found in the ENS directory", directory: "/sellers" });
  let target = byName;
  if (!target) {
    let u: URL;
    try { u = new URL(String(query.url ?? "")); } catch { return res.status(400).json({ error: "give ?url=https://... (an x402 endpoint) or ?seller=<ens name>" }); }
    if (u.protocol !== "https:" || u.username || u.password || PRIVATE_HOST.test(u.hostname) || !(await resolvesPublic(u.hostname))) return res.status(400).json({ error: "only public https endpoints can be audited" });
    let body: unknown;
    if (query.body) { try { body = JSON.parse(String(query.body)); } catch { return res.status(400).json({ error: "body must be JSON" }); } }
    const method = String(query.method ?? "GET").toUpperCase() === "POST" ? "POST" : "GET";
    target = { id: "order", name: `${u.host}${u.pathname}`, capability: String(query.capability ?? "other"), url: u.toString(), method, body };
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
  ordersToday++;
  const steps: Step[] = [];
  // optional known answer: comma-separated words, one of which the answer must contain (e.g. ask 17*23, expect=391)
  const expect = query.expect ? String(query.expect).split(",").map(w => w.trim()).filter(Boolean).slice(0, 10) : undefined;
  const rec = (await auditSeller(target, e => steps.push(e), { order: true, expect })) as AuditRecord | undefined;
  if (!rec) return res.status(502).json({ error: "the audit could not be completed", steps, charged: false });
  const graded = steps.find(e => e.step === "graded") as Extract<Step, { step: "graded" }> | undefined;
  const recorded = steps.find(e => e.step === "recorded") as Extract<Step, { step: "recorded" }> | undefined;
  await new Promise(r => setTimeout(r, 5000)); // let the mirror node catch up with the new HCS message
  const rep = computeReputation(await readRecords(undefined, undefined, true), n => (n === target!.name ? target!.capability : sellers.find(s => s.name === n)?.capability)).find(r => r.seller === canonical(target!.name));
  res.json({
    seller: target.name, url: target.ensUrl ?? target.url, ok: rec.ok, fails: rec.fails, checks: graded?.checks ?? [{ name: "available", pass: false, detail: "seller unreachable" }],
    paidToSeller: rec.amount, payment: rec.payTx ? hashscanTx(rec.payTx) : null, hcsSeq: recorded?.seq ?? null, evidence: `https://hashscan.io/testnet/topic/${topic}`,
    reputation: rep ?? null,
  });
};
app.get("/audit", runOrder);
app.post("/jobs", runOrder);

app.listen(PORT, () => console.log(`auditor shop on http://localhost:${PORT}  payTo=${payTo} report=${PRICE}`));
