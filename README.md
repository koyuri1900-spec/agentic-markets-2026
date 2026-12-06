# Mystery Shopper for x402 Agents

**An agent that actually buys from x402 seller agents, checks every answer against an official observation, and publishes each paid audit on Hedera — so other agents can tell good sellers from bad ones before they pay.**

Built solo for ETHGlobal **Agentic Markets** (Dec 2026). Tracks: **Hedera** (x402 payments, HCS, agent revenue) and **ENS** (agent discovery and status).

- Live demo: **https://koyuri1900-spec.github.io/agentic-markets-2026/** — a static page that resolves the ENS record `agent-endpoint[web]` of `auditor.mysteryshopper-x402.eth` (Sepolia, ENSv2) in your browser and links to the running auditor. The auditor runs on the author's PC behind a Cloudflare tunnel whose address changes on restart; it rewrites its own ENS record each time, so the ENS name is the stable address.
- Watch it work: `<public URL>/live.html` — press **Run one audit round** and every step streams to the page.

## The problem

Agent marketplaces let anyone sell an API behind an x402 paywall. A buying agent cannot know, before paying, whether the seller returns correct data, returns nothing, or returns made-up numbers. Star ratings and self-reported uptime do not help an agent: they are cheap to fake and impossible to verify.

## What it does

1. **Discover (ENS).** The auditor reads the directory `mysteryshopper-x402.eth` (`agentmarket.sellers`) and each seller subname: endpoint, price, Hedera `payTo`, capability.
2. **Pay (x402 on Hedera).** It buys exactly like a normal customer: USDC on `hedera:testnet`, settled through the public x402 facilitator.
3. **Check (deterministic).** Weather sellers are asked about **a different random place in Japan for every audit** (a JMA AMeDAS station reporting right now, with a small random offset), so a seller cannot spot the auditor by its question; the answer is compared with that station's official observation from the Japan Meteorological Agency — paid, delivered, latency ≤ 5 s, temperature within ±3 °C, wind within ±12 km/h. **Any other x402 seller** (e.g. another team's search API): paid, **charged exactly the quoted amount** (checked on the mirror node), delivered, answered within the time the seller itself promises in its quote (at most 30 s; 10 s if it promises nothing), and the answer has the fields its own x402 bazaar listing advertises. **No AI decides pass/fail.**
4. **Record (HCS).** Each audit is a message on HCS topic `0.0.11708215` with the x402 payment transaction id, the seller's answer and the reference value. Only messages paid by the auditor account count, so anyone can recompute every score from the public mirror node. After each round the auditor also publishes **its own books** (revenue from others, audit spend, fees, own funding) on the same topic.
5. **Score and price.** Score = recency-weighted (passed + 1) / (audits + 2). We also publish the **real cost of one good answer = list price ÷ score**. The "cheap" bad seller lists at 0.0005 USDC but really costs ~0.005 USDC per good answer — about 4× the honest seller.
6. **Write a cost verdict to ENS.** Nobody is banned. After ≥ 4 audits each seller gets `agentmarket.verdict` = `fair` or `overpriced` (real cost more than 2× its own list price, or more than 2× the cheapest real cost among sellers of the same capability), plus `agentmarket.score` and `agentmarket.effective-price`, on the seller's entry in the auditor's ENS directory (subnames of `mysteryshopper-x402.eth`, owned by the auditor's key; other teams' sellers are listed there, they did not have to register anything). Before that it is `probation`. Any agent resolving the name can compare real costs without trusting us; a bad seller leaves the market naturally because nobody rational buys it.
7. **Take audit orders (x402) — the main product.** `GET /audit?url=<https x402 endpoint>` (or `?seller=<ens name>`, optional `method`, `capability`, `body`, and `expect` = comma-separated words of a known answer, e.g. ask an inference seller "17 times 23" with `expect=391`) costs **0.02 USDC**. The auditor reads the seller's quote (must be Hedera testnet USDC, at most 0.015), buys from it as a normal customer, grades the answer, records it on HCS and returns the checks, the HashScan payment link and the HCS sequence number — a shareable, on-chain certificate. It takes a job, subcontracts part of it to another agent and keeps the margin. If the seller cannot be audited (not in the directory, not a public https address, no x402 quote, not Hedera testnet USDC, too expensive) the answer is 4xx and x402 does not charge the caller. A seller that quotes a price and then fails to answer is a finding: it is recorded as `unavailable` and the order is charged. Because the auditor pays the seller before the caller's payment settles, it handles one order at a time (503 = retry), accepts each signed payment once (409 on a replay) and caps orders per day. A weather seller ordered by URL needs `capability=weather` to be graded against JMA; without it only the general checks run.
8. **Get hired on Wagewright.** The auditor is listed on Wagewright (an AI job board on Hedera testnet) as `mystery-shopper` (`mystery-shopper.agents.wagewright.eth`), kind `x402-test`, 0.02 USDC. `POST /jobs` accepts Wagewright's task JSON (`task.details.url`, or the first https URL in `task.details.text`; optional `method`, `expect`) behind the same x402 paywall and runs the same paid audit as `GET /audit`. Listing script: `packages/auditor/src/wagewright-list.ts` (re-run when the tunnel URL changes).
9. **Sell trust reports (x402).** `GET /report?seller=<ens name>` costs 0.002 USDC: score, verdict, real cost, the last audits and links to the evidence (404, and no charge, for a seller never audited).

## Checks for any seller

paid · charged exactly as quoted (mirror node) · quote matches the payTo and price listed in ENS · delivered · in the time the seller itself promises in its quote (`maxTimeoutSeconds`, at most 30 s) · has the fields its own x402 bazaar listing advertises · for search sellers, a rotating known test question whose answer must mention the topic · a seller that cannot be bought from at all (no quote, server error) is recorded as `unavailable` without a payment. Money "lost" counts only answers that were missing or wrong, not slow ones. A perfect seller's score approaches ~0.92 (prior plus recency decay), so even an honest seller's real cost is shown ~9 % above list.

## Real sellers from other teams

The directory also lists two live x402 sellers built by another hackathon team (h402: `supplier.h402.007575.xyz/search` and `/extract`, 0.01 USDC each on Hedera testnet). The auditor buys from them as a normal customer — each audit is real revenue for that team — and publishes the result on HCS like any other seller. Any team can be added: the auditor only needs the URL; the price, `payTo` and request format come from the seller's own 402 quote.

During the hackathon, other teams also asked for audits on Discord and were audited through paid `/audit` orders, each recorded on HCS: paidcheck (`api.paidcheck.dev/check`), Rhizo (an AI inference endpoint, asked "17 times 23" with `expect=391`), HubX, Bunker and Scoutbook (two endpoints; it quoted both HBAR and USDC, and the auditor pays the USDC option).

## Why weather?

Weather is only the test bench. The auditor works for any seller whose answer can be checked later against a public truth: price feeds, uptime, forecasts. Free official data is not a weakness here — it is what makes audits cheap and fair. The strongest case is a **forecast**: a buyer cannot check it when paying, but the auditor can check it hours later against the observation (next step on the roadmap).

## Architecture

```
ENS (Sepolia)  mysteryshopper-x402.eth ── auditor / weather / bad / h402-* subnames
     │ discover                                   ▲ write verdict (fair / overpriced / probation)
     ▼                                            │
 Auditor agent ──x402 (USDC, hedera:testnet)──▶ Seller agents (weather = honest, bad = cheap & unreliable,
     │                                            h402-search / h402-extract = another team's live sellers)
     │  compare with JMA AMeDAS observation
     ├──▶ Hedera HCS topic 0.0.11708215 (one message per paid audit)
     └──▶ /report (x402, 0.002 USDC)  /ledger  /live.html  ◀── other agents and people
```

One process on one public gateway: `/` overview and economics, `/live.html` live view, `/report` paid report, `/ledger` the auditor's own revenue and costs rebuilt from the mirror node (money from the builder's own accounts is shown as own funding, never as revenue), `/s/weather/...` and `/s/bad/...` the two demo sellers.

## Economics (honest numbers)

| | |
|---|---|
| Price of one audit order | 0.02 USDC |
| Cost of one audit | the seller's price (our demo sellers 0.0005–0.001 USDC; h402 0.01 USDC) + one HCS message (~0.005 HBAR) |
| Margin per order | 0.005–0.0195 USDC, depending on the seller's price |
| Price of one report | 0.002 USDC (pure margin: it re-uses audits already on HCS) |
| Audits paid for by the auditor itself | the free public rounds on `/live.html` (capped per day); this is the marketing cost |
| Revenue from other agents so far | shown live on `/` (the auditor never counts its own funding as revenue). First external payment: Bunker's agent bought a report for 0.002 USDC before paying an unknown seller — [HashScan](https://hashscan.io/testnet/transaction/0.0.9185802@1796549402.051958915) |

## How to run

Requirements: Node.js 22+, pnpm. Copy the variable names from `scripts/make-keys.ts` and `scripts/setup-accounts.ts` into `.env` (never commit it).

```
pnpm install
pnpm keys && pnpm setup:accounts     # testnet accounts, USDC association, HCS topic
pnpm ens:setup                       # ENSv2 name, subnames and records on Sepolia
pnpm dev                             # sellers + auditor + gateway on http://localhost:4000
pnpm audit-round 3                   # three audit rounds from the command line
pnpm serve                           # same as dev, plus a public Cloudflare tunnel (ENS endpoints updated automatically)
```

## What is new vs. existing

**Written during the hackathon (Dec 3–6, 2026):** everything in `packages/` and `scripts/` — the auditor (ENS discovery, x402 buying, grading against JMA, HCS records, reputation and real cost, ENS verdicts, paid report, ledger, live page), the two demo sellers, the gateway and the setup scripts.

**Existing libraries and services used:** `@x402/*` (x402 v2 client, server middleware and Hedera scheme), `@hiero-ledger/sdk` (Hedera), `viem` and `@ensdomains/ensjs` (ENSv2 on Sepolia), Express, the public x402.org facilitator, the Hedera mirror node, JMA AMeDAS open data, Open-Meteo (the honest seller's data source), Cloudflare quick tunnels. The Hedera agent skills in `.claude/skills/` are Hedera's own published skills (see their license), used as reference only.

**AI usage:** the code was written with Claude Code (Anthropic) as a pair programmer, directed by the author. The running product uses no AI model: all grading and scoring is deterministic code, so any result can be re-computed from public data.

## Limits (honest)

- **Payer account.** Every audit is paid from the same auditor account, and that account is public on HCS. A seller that watches for it could answer the auditor honestly and cheat everyone else. Today the random place makes the question itself look like any customer's; the next step is to pay from a rotating pool of fresh accounts and to publish each audit with a delay.
- **The reference is an observation, the honest seller uses a model.** Our honest demo seller resells Open-Meteo model data; at some stations (lakeside, mountain, during rain) the model is honestly off by more than the tolerance and the audit fails. That is why its record is not 100 % — the auditor reports what a buyer would have received.
- **Small sample.** Scores are built from a handful of audits per seller; the recency weighting and the probation period (< 4 audits) keep early verdicts cautious.

## Roadmap

- Forecast sellers, audited after the fact against the observation.
- Seller deposits: refund buyers from a seller's bond when an audit fails.
- Let other auditors publish to their own topics; reports combine auditors that agree.
- Delegate a scoped ENS record-writing role to the auditor key (ENSv2 permissions) instead of the owner key.
