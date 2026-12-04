// Revenue/expense ledger of the auditor, rebuilt from the public mirror node (HashScan data).
// Money from the builder's own accounts is shown separately and never counted as revenue.
import { MIRROR, USDC_TOKEN_ID, need } from "@am/shared";

type Tx = {
  transaction_id: string;
  consensus_timestamp: string;
  name: string;
  result: string;
  charged_tx_fee: number;
  token_transfers?: { token_id: string; account: string; amount: number }[];
};

export type LedgerEntry = { at: string; kind: "revenue" | "audit-purchase" | "own-funding" | "network-fee"; counterparty: string; external: boolean; usdc: number; hbar: number; tx: string };

export function ownAccounts(): Set<string> {
  return new Set(Object.entries(process.env).filter(([k]) => /^HEDERA_[A-Z]+_ACCOUNT_ID$/.test(k)).map(([, v]) => v!));
}

let ledgerCache: { at: number; value: Awaited<ReturnType<typeof computeLedger>> } | undefined;
/** Cached for 20 s, because the public page polls it. */
export async function buildLedger(fresh = false) {
  if (!fresh && ledgerCache && Date.now() - ledgerCache.at < 20_000) return ledgerCache.value;
  ledgerCache = { at: Date.now(), value: await computeLedger() };
  return ledgerCache.value;
}

async function computeLedger() {
  const me = need("HEDERA_AUDITOR_ACCOUNT_ID");
  const own = ownAccounts();
  const txs: Tx[] = [];
  let next: string | null = `/transactions?account.id=${me}&limit=100&order=asc`;
  while (next) {
    const page = (await (await fetch(`${MIRROR}${next.replace(/^\/api\/v1/, "")}`)).json()) as { transactions: Tx[]; links: { next: string | null } };
    txs.push(...(page.transactions ?? []));
    next = page.links?.next ?? null;
  }
  const entries: LedgerEntry[] = [];
  for (const t of txs) {
    if (t.result !== "SUCCESS") continue;
    const at = new Date(Number(t.consensus_timestamp.split(".")[0]) * 1000).toISOString();
    const usdc = (t.token_transfers ?? []).filter(x => x.token_id === USDC_TOKEN_ID);
    const mine = usdc.find(x => x.account === me);
    if (mine) {
      const other = usdc.find(x => x.account !== me && Math.sign(x.amount) === -Math.sign(mine.amount))?.account ?? "?";
      const external = !own.has(other);
      const kind = mine.amount > 0 ? (external ? "revenue" : "own-funding") : "audit-purchase";
      entries.push({ at, kind, counterparty: other, external, usdc: mine.amount / 1e6, hbar: 0, tx: t.transaction_id });
    }
    // Fees the auditor paid itself (HCS records); x402 settlement fees are paid by the facilitator.
    if (t.transaction_id.startsWith(`${me}-`) && t.charged_tx_fee > 0) {
      entries.push({ at, kind: "network-fee", counterparty: "hedera", external: true, usdc: 0, hbar: -t.charged_tx_fee / 1e8, tx: t.transaction_id });
    }
  }
  const sum = (k: LedgerEntry["kind"]) => entries.filter(e => e.kind === k).reduce((s, e) => s + e.usdc, 0);
  const revenueExternal = sum("revenue");
  const auditSpend = -sum("audit-purchase");
  const hbarFees = -entries.filter(e => e.kind === "network-fee").reduce((s, e) => s + e.hbar, 0);
  const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
  return {
    account: me,
    summary: {
      revenueExternalUsdc: r6(revenueExternal),
      auditPurchasesUsdc: r6(auditSpend),
      networkFeesHbar: r6(hbarFees),
      ownFundingUsdc: r6(sum("own-funding")),
      profitUsdcBeforeFees: r6(revenueExternal - auditSpend),
    },
    entries,
  };
}
