// The auditor's own x402 wallet: it buys from sellers exactly like a normal customer would.
import { wrapFetchWithPayment, x402Client, decodePaymentResponseHeader } from "@x402/fetch";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { NETWORK, need } from "@am/shared";

const signer = createClientHederaSigner(need("HEDERA_AUDITOR_ACCOUNT_ID"), PrivateKey.fromStringECDSA(need("HEDERA_AUDITOR_PRIVATE_KEY")), { network: NETWORK });
const client = new x402Client().register(NETWORK, new ExactHederaScheme(signer));
const payFetch = wrapFetchWithPayment(fetch, client);

export type Purchase = { status: number; body: unknown; ms: number; payTx?: string; payTo?: string; amount?: string };

export async function buy(url: string): Promise<Purchase> {
  // Read the price quote first (free 402 response) so we know payTo and amount for the record.
  const quote = await fetch(url);
  let payTo: string | undefined, amount: string | undefined;
  const pr = quote.headers.get("PAYMENT-REQUIRED");
  if (pr) {
    const req = JSON.parse(Buffer.from(pr, "base64").toString("utf8")) as { accepts: { payTo: string; amount: string }[] };
    payTo = req.accepts[0]?.payTo;
    amount = req.accepts[0]?.amount;
  }
  const t0 = Date.now();
  const res = await payFetch(url);
  const ms = Date.now() - t0;
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  const header = res.headers.get("PAYMENT-RESPONSE");
  const settle = header ? (decodePaymentResponseHeader(header) as { success?: boolean; transaction?: string }) : undefined;
  return { status: res.status, body, ms, payTx: settle?.success ? settle.transaction : undefined, payTo, amount };
}
