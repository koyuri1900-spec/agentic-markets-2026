// Demo buyer agent: pays a seller via x402 and prints the result with the HashScan link.
import { wrapFetchWithPayment, x402Client, decodePaymentResponseHeader } from "@x402/fetch";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { NETWORK, need, hashscanTx } from "@am/shared";

const url = process.argv[2] ?? "http://localhost:4101/weather";
const signer = createClientHederaSigner(
  need("HEDERA_BUYER_ACCOUNT_ID"),
  PrivateKey.fromStringECDSA(need("HEDERA_BUYER_PRIVATE_KEY")),
  { network: NETWORK },
);
const client = new x402Client().register(NETWORK, new ExactHederaScheme(signer));
const fetchWithPayment = wrapFetchWithPayment(fetch, client);

const res = await fetchWithPayment(url);
console.log("status", res.status);
console.log(await res.text());
const pr = res.headers.get("PAYMENT-RESPONSE");
if (pr) {
  const settle = decodePaymentResponseHeader(pr) as { transaction?: string };
  console.log("settlement", settle);
  if (settle.transaction) console.log("HashScan:", hashscanTx(settle.transaction));
}
