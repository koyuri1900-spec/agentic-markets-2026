// Writes audit records to the public HCS topic and reads them back through the mirror node.
import { AccountId, Client, PrivateKey, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { MIRROR, need } from "@am/shared";

export type AuditRecord = {
  v: 1;
  seller: string; // ENS name
  payTo: string; // seller's Hedera account
  payTx: string; // x402 settlement transaction id (proof the audit was a real paid purchase)
  amount: string; // USDC base units paid
  ok: boolean; // all checks passed
  fails: string[]; // names of failed checks
  ms: number; // latency
  ts: string;
};

let client: Client | undefined;
function auditorClient() {
  client ??= Client.forTestnet().setOperator(
    AccountId.fromString(need("HEDERA_AUDITOR_ACCOUNT_ID")),
    PrivateKey.fromStringECDSA(need("HEDERA_AUDITOR_PRIVATE_KEY")),
  );
  return client;
}

export async function publish(record: AuditRecord): Promise<{ topicSeq: string }> {
  const tx = await new TopicMessageSubmitTransaction().setTopicId(need("HCS_TOPIC_ID")).setMessage(JSON.stringify(record)).execute(auditorClient());
  const rx = await tx.getReceipt(auditorClient());
  return { topicSeq: rx.topicSequenceNumber?.toString() ?? "?" };
}

export function closeClient() {
  client?.close();
}

/** Reads every record on the topic. Only messages paid for by the auditor account are trusted. */
export async function readRecords(topicId = need("HCS_TOPIC_ID"), auditor = need("HEDERA_AUDITOR_ACCOUNT_ID")) {
  const out: (AuditRecord & { seq: number; consensusAt: string })[] = [];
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
        if (r.v === 1) out.push({ ...r, seq: m.sequence_number, consensusAt: m.consensus_timestamp });
      } catch {
        /* ignore non-JSON messages */
      }
    }
    next = page.links?.next ?? null;
  }
  return out;
}
