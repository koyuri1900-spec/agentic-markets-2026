// Shared constants and helpers for all agents.
export const NETWORK = "hedera:testnet" as const;
export const USDC_TOKEN_ID = "0.0.429274";
export const FACILITATOR_URL = process.env.FACILITATOR_URL ?? "https://x402.org/facilitator";
export const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";

/** Reads a required environment variable (values come from the git-ignored .env). */
export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name} in .env`);
  return v;
}

/** Link to a transaction on HashScan (testnet). */
export const hashscanTx = (txId: string) => `https://hashscan.io/testnet/transaction/${txId}`;
