// The auditor's own x402 wallet: it buys from sellers exactly like a normal customer would.
import { wrapFetchWithPayment, x402Client, decodePaymentResponseHeader } from "@x402/fetch";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { NETWORK, need } from "@am/shared";

const signer = createClientHederaSigner(need("HEDERA_AUDITOR_ACCOUNT_ID"), PrivateKey.fromStringECDSA(need("HEDERA_AUDITOR_PRIVATE_KEY")), { network: NETWORK });
const client = new x402Client().register(NETWORK, new ExactHederaScheme(signer));
const payFetch = wrapFetchWithPayment(fetch, client);

export type Purchase = {
  status: number; body: unknown; ms: number; payTx?: string; payTo?: string; amount?: string; asset?: string;
  quoteNetwork?: string; expectKeys?: string[]; // from the seller's own advertisement (x402 bazaar extension)
};
export type CallSpec = { method?: string; body?: unknown };

export async function buy(url: string, spec: CallSpec = {}): Promise<Purchase> {
  // Read the price quote first (free 402 response): payTo, amount, and what the seller promises to return.
  const method = spec.method ?? "GET";
  const init = (body: unknown): RequestInit => (method === "GET" ? { method } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const quote = await fetch(url, init(spec.body));
  let payTo: string | undefined, amount: string | undefined, asset: string | undefined, quoteNetwork: string | undefined, expectKeys: string[] | undefined;
  let body = spec.body;
  const pr = quote.headers.get("PAYMENT-REQUIRED");
  if (pr) {
    const req = JSON.parse(Buffer.from(pr, "base64").toString("utf8")) as {
      accepts: { payTo: string; amount: string; asset: string; network: string }[];
      extensions?: { bazaar?: { info?: { input?: { body?: unknown }; output?: { example?: Record<string, unknown> } } } };
    };
    const a = req.accepts.find(x => x.network === NETWORK) ?? req.accepts[0];
    ({ payTo, amount, asset } = a ?? {});
    quoteNetwork = a?.network;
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
  return { status: res.status, body: parsed, ms, payTx: settle?.success ? settle.transaction : undefined, payTo, amount, asset, quoteNetwork, expectKeys };
}
