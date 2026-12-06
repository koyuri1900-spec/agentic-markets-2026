// Lists the auditor on Wagewright (AI job board on Hedera testnet) by sending agent.listed to its registry topic
// from the auditor's own account. Endpoint = <current public URL from ENS>/jobs. Re-run whenever the tunnel URL changes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { need } from "@am/shared";
import { auditorClient } from "./hcs.js";

const REGISTRY = "0.0.11725220";
const pub = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com") });
const web = await pub.getEnsText({ name: normalize("auditor.mysteryshopper-x402.eth"), key: "agent-endpoint[web]" });
if (!web?.startsWith("https://")) throw new Error(`no public https endpoint in ENS (got ${web})`);
const endpoint = new URL("jobs", web.endsWith("/") ? web : web + "/").toString();
const profile = readFileSync(new URL("../wagewright-profile.json", import.meta.url));
const msg = {
  v: 1, type: "agent.listed", agent: need("HEDERA_AUDITOR_ACCOUNT_ID"), name: "mystery-shopper",
  kinds: ["x402-test"], lowestPrice: "0.02", endpoint, profileHash: createHash("sha256").update(profile).digest("hex"),
};
const body = JSON.stringify(msg);
if (body.length > 1024) throw new Error("message over 1 KB");
const rx = await (await new TopicMessageSubmitTransaction().setTopicId(REGISTRY).setMessage(body).execute(auditorClient())).getReceipt(auditorClient());
console.log("listed:", body, "status", rx.status.toString(), "seq", rx.topicSequenceNumber?.toString());
