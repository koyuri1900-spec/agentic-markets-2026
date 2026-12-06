// The auditor's own x402 wallet: it buys from sellers exactly like a normal customer would.
import { wrapFetchWithPayment, x402Client, decodePaymentResponseHeader } from "@x402/fetch";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { NETWORK, USDC_TOKEN_ID, need } from "@am/shared";

const signer = createClientHederaSigner(need("HEDERA_AUDITOR_ACCOUNT_ID"), PrivateKey.fromStringECDSA(need("HEDERA_AUDITOR_PRIVATE_KEY")), { network: NETWORK });
// Sellers may quote both HBAR and USDC on the same network: always pay (and grade) the USDC option.
type Accept = { network: string; asset: string };
const pickAccept = <T extends Accept>(list: T[]): T | undefined =>
  list.find(x => x.network === NETWORK && x.asset === USDC_TOKEN_ID) ?? list.find(x => x.network === NETWORK) ?? list[0];
const client = new x402Client((_v, reqs) => pickAccept(reqs)!).register(NETWORK, new ExactHederaScheme(signer));
const payFetch = wrapFetchWithPayment(fetch, client);

export type Purchase = {
  status: number; body: unknown; ms: number; payTx?: string; payTo?: string; amount?: string; asset?: string;
  quoteNetwork?: string; expectKeys?: string[]; // from the seller's own advertisement (x402 bazaar extension)
  quoteStatus?: number; maxTimeoutSeconds?: number; // the seller's own promise of how long an answer may take
};
export type CallSpec = { method?: string; body?: unknown };

export async function buy(url: string, spec: CallSpec = {}): Promise<Purchase> {
  // Read the price quote first (free 402 response): payTo, amount, and what the seller promises to return.
  const method = spec.method ?? "GET";
  const init = (body: unknown): RequestInit => ({ ...(method === "GET" ? { method } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) }), redirect: "manual", signal: AbortSignal.timeout(35_000) });
  const quote = await fetch(url, init(spec.body));
  let payTo: string | undefined, amount: string | undefined, asset: string | undefined, quoteNetwork: string | undefined, expectKeys: string[] | undefined, maxTimeoutSeconds: number | undefined;
  let body = spec.body;
  const pr = quote.headers.get("PAYMENT-REQUIRED");
  if (pr) {
    const req = JSON.parse(Buffer.from(pr, "base64").toString("utf8")) as {
      accepts: { payTo: string; amount: string; asset: string; network: string; maxTimeoutSeconds?: number }[];
      extensions?: { bazaar?: { info?: { input?: { body?: unknown }; output?: { example?: Record<string, unknown> } } } };
    };
    const a = pickAccept(req.accepts);
    ({ payTo, amount, asset } = a ?? {});
    quoteNetwork = a?.network;
    maxTimeoutSeconds = a?.maxTimeoutSeconds;
    const info = req.extensions?.bazaar?.info;
    body ??= info?.input?.body; // use the seller's own example request when ENS gives none
    const ex = info?.output?.example;
    if (ex && typeof ex === "object") expectKeys = Object.keys(ex);
  }
  const t0 = Date.now();
  const res = await payFetch(url, init(body));
  const ms = Date.now() - t0;
  const text = await res.text();
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = undefined; }
  const header = res.headers.get("PAYMENT-RESPONSE");
  const settle = header ? (decodePaymentResponseHeader(header) as { success?: boolean; transaction?: string }) : undefined;
  return { status: res.status, body: parsed, ms, payTx: settle?.success ? settle.transaction : undefined, payTo, amount, asset, quoteNetwork, expectKeys, quoteStatus: quote.status, maxTimeoutSeconds };
}

/** Read a seller's free 402 price quote without paying (used to refuse orders we cannot afford or reach). */
export async function readQuote(url: string, spec: CallSpec = {}) {
  const method = spec.method ?? "GET";
  const r = await fetch(url, { ...(method === "GET" ? { method } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(spec.body ?? {}) }), redirect: "manual", signal: AbortSignal.timeout(15_000) });
  const pr = r.headers.get("PAYMENT-REQUIRED");
  if (r.status !== 402 || !pr) return { status: r.status };
  const req = JSON.parse(Buffer.from(pr, "base64").toString("utf8")) as { accepts: { payTo: string; amount: string; asset: string; network: string }[] };
  const a = pickAccept(req.accepts.filter(x => x.network === NETWORK));
  return { status: r.status, accept: a };
}
