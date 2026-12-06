# Final end-to-end test report

Date: 2026-12-06 (about 11:00–11:25 JST), before the Discord announcement and the submission.
Tested: the running product on the author's PC behind the public Cloudflare quick tunnel, Hedera testnet, ENSv2 on Sepolia, and the GitHub Pages landing page.
Method: every scenario was actually executed unless marked "unit" (synthetic input to the real function) or "by inspection". Paid calls were made from the author's own buyer account `0.0.11708159` (own funding, never counted as revenue). Transaction ids are shortened; the full ids are in the HCS records.

## Result

**Ready to announce: yes**, after the fixes below. One blocking defect was found and fixed (the public live page showed nothing for two minutes), plus one cost-drain weakness and several smaller ones.

## Balances (mirror node)

| Account | Before | After | Change |
|---|---|---|---|
| Buyer `0.0.11708159` | 14.976 USDC, 0.0780 HBAR | 14.850 USDC, 0.0780 HBAR | −0.126 USDC (6 audit orders, 3 reports; all paid to the auditor) |
| Auditor `0.0.11708160` | 4.941 USDC, 2.2994 HBAR | 5.0005 USDC, 2.2186 HBAR | +0.126 from the buyer, −0.0665 to sellers (0.06 of it to the other team, h402), −0.081 HBAR fees |

Budget used: 0.1925 USDC of 0.4 (counting the buyer→auditor payments too) and 0.081 HBAR of 0.6. Sepolia gas for ENS writes is negligible (about 0.00000015 ETH per write, 0.04998 ETH left).

## Defects found and fixed

| # | Severity | Defect | Fix |
|---|---|---|---|
| D1 | **Blocking** | Through the public tunnel the live page showed only "starting a round…" for the whole round (2 min 6 s) and then every step at once. The Cloudflare quick tunnel holds back a streamed (SSE) response until it ends. On `localhost` it streamed normally, which hid the problem. | The round now runs in the background and the page polls `GET /live/events?run=&from=` once a second (`POST /live/start` starts it). `GET /live/run` (SSE) is kept for direct connections. Re-test through the tunnel: steps appear 1–4 s after they happen. A visitor who opens the page while someone else's round is running now sees that round too. |
| D2 | High (cost drain) | A signed x402 payment replayed against `/audit` passes the facilitator's verification, the handler runs (the auditor pays the seller), and only then settlement fails with `DUPLICATE_TRANSACTION`. Confirmed on `/report`: replay → handler ran → 402. An attacker with their own seller could collect up to 0.015 USDC per replay. | Before the paywall, `/audit` now accepts each payment signature once (409 on replay), runs one order at a time (503 + Retry-After) and has a daily cap (`ORDER_DAILY_CAP`, 100). Re-test: replay → 409, twice; parallel order → 503; neither charged. |
| D3 | Medium | SSRF guard for `/audit?url=` looked only at the text of the host name: a public name resolving to a private address (e.g. `localtest.me` → 127.0.0.1), `[::ffff:127.0.0.1]`, link-local IPv6, CGNAT range and redirects were not blocked; a too-wide pattern also blocked legitimate hosts starting with `fc`/`fd`. | Host must resolve (DNS) only to public addresses; pattern extended and corrected; URLs with credentials refused; redirects are no longer followed when reading a quote or buying. Unit run over 17 URLs: all private forms blocked, public ones allowed. |
| D4 | Medium | A seller that could never be bought from (only `unavailable` records, price unknown) got real cost 0 and therefore the verdict `fair` after 4 audits. | With no known price the verdict is decided by the score alone (`overpriced` below 0.5). Unit run: 5× unavailable → `overpriced`. |
| D5 | Low | `/audit?seller=bad` (short label) answered 404; the `/audit` answer for a directory seller exposed the internal address `http://localhost:4000/...`. | Short labels are accepted on `/audit` and `/report`; the answer shows the ENS endpoint. Re-tested. |
| D6 | Low | Live page: when the daily cap was reached the button stayed enabled and only a log line appeared; rows of ordered audits said "ordered by another agent" even for the author's own test orders; sellers audited by URL were shown by the first label of their host ("supplier"); an ENS write that only changed the score read "fair → fair"; nothing told the viewer that the last phase (ENS writes) takes 1–2 minutes. | `/live/state` reports `capped`, the button is disabled with a hint; the label is now "paid order via /audit"; URL sellers are shown in full; "ENS score updated: score 0.819, verdict stays fair"; a hint is shown during the ENS phase. |
| D7 | Low | Overview page inserted seller names and statuses into HTML without escaping (names of URL-ordered sellers are caller-controlled; in practice URL parsing percent-encodes `<`, `>`, `"`), and did not mention the main product `/audit`. Landing page used the ENS record as a link without checking it. | Escaping added on both pages (also `'`), `/audit` example added to the overview; the landing page accepts only an `https:` URL and uses its origin. |
| D8 | Text | README: generic latency rule said "≤ 10 s" (real rule: the seller's own promise, max 30 s, 10 s if none); verdict rule omitted "more than 2× its own list price"; order rules (what is refused, what is charged) were incomplete. Demo script did not warn that the honest seller sometimes fails. | README and `docs/DEMO-SCRIPT.md` corrected. |

## Still open (not fixed)

| Severity | Item |
|---|---|
| Low | The honest demo seller (Open-Meteo model data) failed 2 of 18 audits because the model really differed from the JMA observation (HCS #40: Minami-Komatsu, lakeside, rain: seller 18.1 °C / 14.1 km/h, observation 14.4 °C / 1.1 km/h; verified independently against both sources). The grading is correct; the risk is only that this happens during the demo recording. Documented in README (Limits) and in the demo script. |
| Low | x402 runs the handler before settlement, so a caller whose payment verifies but then fails to settle for another reason (e.g. balance moved in between) still costs the auditor up to 0.015 USDC per order. Bounded by one-at-a-time and the daily cap (worst case 1.5 USDC/day, testnet). |
| Low | The refusal "seller asks more than 0.015 USDC" could not be executed live: no public Hedera-testnet x402 seller with such a price was found. Verified by inspection only (`Number(amount) > 15000` → 422 before any purchase). |
| Low | For up to 5 minutes after a restart the seller cards show the previous tunnel address as "endpoint (from ENS)" (seller list cached while ENS is being rewritten). Audits are not affected: an address on any of our old tunnels is called through the local gateway. |
| Low | Sellers audited by URL through our own tunnel stay in the overview table under the old tunnel host name (e.g. HCS #41). Cosmetic. |
| Info | Each public round makes up to 4 ENS writes and takes 1.5–2 minutes in total (audits about 40 s, then ENS). The 60 s cooldown counts from the start of the round. |
| Info | Revenue from other agents is still 0: every order so far came from the author's own buyer account and is correctly shown as own funding. |

## Scenario matrix

Legend: PASS = behaved as expected; FIXED = failed first, passed after the fix.

### A. Judge path

| # | Scenario | Steps | Expected | Actual | Result |
|---|---|---|---|---|---|
| A1 | Landing page builds | `gh api .../pages`, GET the Pages URL | built, 200 | `status: built`, 200 | PASS |
| A2 | Landing → ENS → live | Open the Pages URL in a browser | resolves `agent-endpoint[web]` of `auditor.mysteryshopper-x402.eth`, checks `/health`, shows the button | "Online. Resolved from ENS: https://…trycloudflare.com/", link to `/live.html`; no console errors. Repeated after each of the two restarts: the new address was in ENS within about 2 minutes | PASS |
| A3 | Live → overview | Click "← overview" / open `/` on the tunnel | economics, seller table, snippet | rendered, no console errors | PASS |
| A4 | Tunnel down | GET `/health` on two dead tunnel addresses | page must show "offline", evidence links stay | dead tunnels answer 530 without CORS → the page's fetch fails → "offline" branch (by inspection of the branch; the 530 was measured) | PASS |
| A5 | ENS RPC or module CDN failure | by inspection | caught, "Could not read ENS", evidence links stay | whole resolve block is inside one try/catch | PASS (inspection) |
| A6 | Auditor cannot reach ENS | by inspection | falls back to the two local demo sellers | `loadSellers` catch → static list | PASS (inspection) |

### B. Live page (through the public tunnel, in a browser)

| # | Scenario | Expected | Actual | Result |
|---|---|---|---|---|
| B1 | Run one round, steps appear live | each step within seconds | First run: nothing for 2 min 6 s, then all at once (D1). After the fix: found 11:17:11, paid :14, PASS :15, bad FAIL :21, search paid :33, extract paid :46, scoring :49 | FIXED |
| B2 | Weather seller steps | random JMA station, seller vs observation, checks, HCS | Enbetsu (13086): 0.3 °C / 2.5 km/h vs −1.9 / 11.9, PASS, 7 checks, HCS #50 | PASS |
| B3 | Bad seller steps | FAIL with reasons | "service busy", FAIL delivered/temperature/wind, HCS #51; earlier rounds: wrong temperature (#46), slow + wrong (#35) | PASS |
| B4 | Other team's search seller | paid 0.01, relevant, as advertised, charged as quoted, matches ENS | PASS with all 8 checks, 10.4 s against the seller's own 30 s limit, HCS #52 | PASS |
| B5 | Other team's extract seller | same | PASS, HCS #53 | PASS |
| B6 | Unavailable seller | recorded without payment, row says "unavailable · not paid" | HCS #37 (from the round before this test, seller answered 502): `kind: unavailable`, amount 0, row rendered "FAIL available … unavailable · not paid". The seller was back up during this test, so the step itself was not re-triggered | PASS (existing record) |
| B7 | ENS writes after the round | score/verdict written, Etherscan links | 4 writes (weather 0.819, bad 0.097, search 0.697, extract 0.716), ENS values equal the computed scores afterwards; extract moved `probation → fair` at its 4th audit in the previous round | PASS |
| B8 | Busy while running | second start refused | `POST /live/start` → `{"busy":{…,"run":"…"}}`; old SSE endpoint → `busy` | PASS |
| B9 | Cooldown | button disabled with seconds | `/live/state` `cooldownSec: 57` right after a start; hint text shown | PASS |
| B10 | Daily cap | clear message, button disabled | simulated in the page (state with `capped: true`, and a `busy/capped` event): hint "Daily limit of free public rounds reached…", button disabled | FIXED (D6) |
| B11 | Server unreachable | red banner, button disabled, recovers | simulated in the page (fetch failing): "Server is not reachable right now…", disabled; recovered on the next refresh | PASS |
| B12 | Recent table | paid, unavailable and ordered rows; URL sellers readable | rows #36–#53 rendered; ordered rows marked "paid order via /audit"; `supplier.h402.007575.xyz/search` shown in full | FIXED (D6) |
| B13 | Japanese/English labels | both present, nothing broken | check names carry Japanese labels (支払い, 答えが届いた, 速さ, 気温, 風速, 見積もりどおりの請求, 質問に合った答え, 宣伝どおり, ENS の登録どおり) | PASS |
| B14 | `GET /live/start` | must not start a round | 404 (POST only) | PASS |

### C. `/audit` (0.02 USDC)

| # | Scenario | Expected | Actual | Result |
|---|---|---|---|---|
| C1 | No payment | 402 with quote: 20000 units of `0.0.429274` to the auditor, https resource URL | as expected | PASS |
| C2 | `seller=weather.mysteryshopper-x402.eth` | 200, checks, payment link, HCS seq, reputation | 200, HCS #40 (FAIL temperature, wind: a real model/observation gap, see Still open) and #43 (PASS); buyer charged 0.02 each (…2734.07, …3102.17) | PASS |
| C3 | `seller=bad` (short label) | 200 | first 404 (D5); after the fix 200, FAIL delivered/temperature/wind, HCS #44, reputation 0/15, overpriced | FIXED |
| C4 | `seller=h402-extract…` | 200, or 422 while the seller is down | seller was up: 200, PASS, 6 checks, auditor paid 0.01 (…2674.30), HCS #39 | PASS |
| C5 | `url=<our tunnel>/s/weather/weather&capability=weather` | graded as weather against JMA | 200 PASS, Noboribetsu, HCS #41, new seller entry with 1 audit, probation | PASS |
| C6 | `url=https://supplier.h402.007575.xyz/search&method=POST&capability=search` (external seller) | bought with the seller's own example request / test question, graded | 200 PASS incl. `relevant` and `as advertised`, auditor paid 0.01 (…2770.84), HCS #42 | PASS |
| C7 | Records carry `order: true` | yes | HCS #39–#44 all have `order: true`; round records do not | PASS |
| C8 | Unknown seller | 404, no charge | 404 | PASS |
| C9 | No `url` | 400, no charge | 400 | PASS |
| C10 | `http://example.com/x` | 400 | 400 | PASS |
| C11 | `https://localhost:4000/…`, `https://127.0.0.1/x`, `https://192.168.1.1/x`, `https://[::1]/x` | 400 | 400 for all four | PASS |
| C12 | Private address behind a public name, mapped IPv6, link-local, CGNAT, credentials | refused | not covered before (D3); unit run after the fix: all blocked | FIXED |
| C13 | `https://example.com/` (not x402) | 422, no charge | 422 "did not answer with an x402 price quote (HTTP 200)" | PASS |
| C14 | `https://x402.org/protected` (Base Sepolia / Solana only) | 422, no charge | 422 "the seller does not accept Hedera testnet" | PASS |
| C15 | Seller price above 0.015 USDC | 422, no charge | not executable live | inspection only |
| C16 | `body={notjson` | 400 | 400 "body must be JSON" | PASS |
| C17 | Refusals do not charge | buyer's transfers on the mirror node | after C8–C16 the buyer's only new transfer was the successful C4 order (14.976 → 14.956) | PASS |
| C18 | Replay of the same payment | no second purchase | after the fix: 409 twice, no PAYMENT-RESPONSE, no purchase | FIXED (D2) |
| C19 | Two orders at once | second refused, not charged | 503 "another order is being audited" | FIXED (D2) |
| C20 | Paywall bypass attempts | 402 or 404 | `/AUDIT`, `/audit/`, `/Report`, `//report`, `/report%2F`, `/%72eport`, HEAD → 402; `/./audit`, POST → 404 | PASS |

### D. `/report` (0.002 USDC)

| # | Scenario | Expected | Actual | Result |
|---|---|---|---|---|
| D1r | Known seller, via the tunnel | 200, score, verdict, last 5 audits with links | 200; weather 15 audits, 13 passed, score 0.776, fair; charged 0.002 (…2787.07) | PASS |
| D2r | Seller audited by URL | 200 | `seller=supplier.h402.007575.xyz/search` → 200, probation, 1 audit | PASS |
| D3r | Unknown seller | 404, no charge | 404, no transfer | PASS |
| D4r | Same payment sent three times | charged once | first 200 and settled (…2826.80); replays 402 with `DUPLICATE_TRANSACTION`; buyer charged once. (The replayed handler does run; harmless for `/report`, which spends nothing — this observation led to D2 for `/audit`.) | PASS |

### E. Grading and verdicts

| # | Scenario | Actual | Result |
|---|---|---|---|
| E1 | Honest weather seller passes | 16 of 18; the two failures are real model/observation gaps | PASS (see Still open) |
| E2 | Bad seller fails | 0 of 17: wrong numbers, empty answers, slow answers | PASS |
| E3 | Weather thresholds (unit) | 5.1 s → latency; +3.0 °C / +12 km/h pass; +3.1 / +12.1 fail; numbers as strings → not delivered | PASS |
| E4 | Generic latency (unit) | no promise: 9 s pass, 11 s fail; promise 300 s: 29 s pass, 31 s fail (30 s ceiling); promise 5 s: 6 s fail | PASS |
| E5 | As advertised / relevant (unit) | empty body → delivered + as advertised fail; filler text → relevant fails | PASS |
| E6 | Charged as quoted | every paid audit: "quote N, ledger shows N to <payTo>" from the mirror node | PASS |
| E7 | Matches ENS | present for directory sellers, absent for URL orders (nothing to compare with) | PASS |
| E8 | Loss excludes slow-only failures | h402-search has 2 latency-only failures and `lossUsdc: 0`; unit: 4× latency-only → loss 0 | PASS |
| E9 | Verdict rules (unit + live) | < 4 audits probation; bad overpriced (0.005166 vs honest 0.00122, 4.2×); score < 0.5 overpriced; never-buyable seller overpriced (D4) | FIXED |
| E10 | Score formula | recency-weighted, perfect 6/6 → 0.85 (approaches ~0.92 as README says) | PASS |

### F. Ledger

| # | Scenario | Actual | Result |
|---|---|---|---|
| F1 | Own funding is never revenue | all 12 incoming transfers come from the buyer `0.0.11708159` → `own-funding` 5.148 USDC; `revenueExternalUsdc: 0` | PASS |
| F2 | Purchases | to own demo sellers (`external: false`) and 0.12 USDC to h402 `0.0.11734922` (`external: true`); total 0.1475 | PASS |
| F3 | Fees | 0.281 HBAR over 54 HCS messages (about 0.0053 HBAR each) | PASS |
| F4 | Books on HCS | HCS #54 `kind: ledger` with the same four figures as `/ledger`; books messages are not counted as audits | PASS |
| F5 | Overview page | same figures rendered on `/` | PASS |

### G. Security quick pass

| # | Item | Result |
|---|---|---|
| G1 | HTML escaping of seller-controlled strings | live page escaped already; overview and landing page fixed (D7) |
| G2 | SSRF | fixed (D3) |
| G3 | Cost drain: public rounds | cooldown 60 s, daily cap 40, POST-only start |
| G4 | Cost drain: orders | fixed (D2); residual risk listed under Still open |
| G5 | Paywall bypass | none found (C20) |
| G6 | Secrets | none in the repository or in any response; pre-commit check active |

### H. Documentation against behaviour

README steps 3, 6, 7 and Limits, and `docs/DEMO-SCRIPT.md` were corrected (D8). Checked and correct as written: prices (0.02 / 0.002), HCS fee (~0.005 HBAR), margin range, "about 4× the honest seller" (measured 3.8–4.2×; the README said 3–4× and ~0.004, updated), score formula, books on HCS, own funding never counted as revenue, `pnpm` commands.
