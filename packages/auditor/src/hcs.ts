// Writes audit records to the public HCS topic and reads them back through the mirror node.
import { AccountId, Client, PrivateKey, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { MIRROR, need } from "@am/shared";

export type AuditRecord = {
  v: 1;
  seller: string; // ENS name
  payTo: string; // seller's Hedera account
  payTx: string; // x402 settlement transaction id (proof the audit was a real paid purchase); "" when the seller was unavailable
  amount: string; // USDC base units paid
  ok: boolean; // all checks passed
  fails: string[]; // names of failed checks
  ms: number; // latency
  ts: string;
  got?: { t: number | null; w: number | null }; // seller's answer (temperature C, wind km/h), so anyone can re-check
  ref?: { t: number; w: number; src?: string }; // the auditor's reference (official JMA observation)
  kind?: "unavailable"; // the seller could not be bought from at all (no price quote / server error): nothing was paid
  order?: boolean; // audit commissioned and paid for by another agent through GET /audit
};

let client: Client | undefined;
export function auditorClient() {
  client ??= Client.forTestnet().setOperator(
    AccountId.fromString(need("HEDERA_AUDITOR_ACCOUNT_ID")),
    PrivateKey.fromStringECDSA(need("HEDERA_AUDITOR_PRIVATE_KEY")),
  );
  return client;
}

/** The auditor's own books, published on the same topic after each round (Hedera bonus: ledger on HCS). */
export type LedgerRecord = { v: 1; kind: "ledger"; account: string; revenueExternalUsdc: number; auditPurchasesUsdc: number; networkFeesHbar: number; ownFundingUsdc: number; ts: string };

export async function publish(record: AuditRecord | LedgerRecord): Promise<{ topicSeq: string }> {
  const tx = await new TopicMessageSubmitTransaction().setTopicId(need("HCS_TOPIC_ID")).setMessage(JSON.stringify(record)).execute(auditorClient());
  const rx = await tx.getReceipt(auditorClient());
  return { topicSeq: rx.topicSequenceNumber?.toString() ?? "?" };
}

export function closeClient() {
  client?.close();
}

type Stored = AuditRecord & { seq: number; consensusAt: string };
let cache: { at: number; key: string; list: Stored[] } | undefined;

/** Reads every record on the topic. Only messages paid for by the auditor account are trusted.
 *  Results are cached for 20 s (the public page polls); pass fresh=true right after publishing. */
export async function readRecords(topicId = need("HCS_TOPIC_ID"), auditor = need("HEDERA_AUDITOR_ACCOUNT_ID"), fresh = false): Promise<Stored[]> {
  const key = `${topicId}/${auditor}`;
  if (!fresh && cache && cache.key === key && Date.now() - cache.at < 20_000) return cache.list;
  const list = await fetchRecords(topicId, auditor);
  cache = { at: Date.now(), key, list };
  return list;
}

async function fetchRecords(topicId: string, auditor: string) {
  const out: Stored[] = [];
  let next: string | null = `/topics/${topicId}/messages?limit=100&order=asc`;
  while (next) {
    const page = (await (await fetch(`${MIRROR}${next.replace(/^\/api\/v1/, "")}`)).json()) as {
      messages: { message: string; sequence_number: number; consensus_timestamp: string; payer_account_id: string }[];
      links: { next: string | null };
    };
    for (const m of page.messages ?? []) {
      if (m.payer_account_id !== auditor) continue;
      try {
        const r = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")) as AuditRecord;
        if (r.v === 1 && typeof r.seller === "string") out.push({ ...r, seq: m.sequence_number, consensusAt: m.consensus_timestamp });
      } catch {
        /* ignore non-JSON messages */
      }
    }
    next = page.links?.next ?? null;
  }
  return out;
}
