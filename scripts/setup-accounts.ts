// One-time setup on Hedera testnet, paid by the faucet-funded operator:
// - creates an account for each role (ECDSA key from .env)
// - associates testnet USDC with every account
// - creates the public HCS topic for audit records
// Results (account ids, topic id) are appended to .env. Private keys are never printed.
import { readFileSync, appendFileSync } from "node:fs";
import {
  AccountCreateTransaction,
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TokenAssociateTransaction,
  TopicCreateTransaction,
} from "@hiero-ledger/sdk";

const USDC = "0.0.429274";
const envPath = new URL("../.env", import.meta.url);
const readEnv = () =>
  Object.fromEntries(
    readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .filter(l => /^[A-Z0-9_]+=/.test(l))
      .map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
const save = (k: string, v: string) => appendFileSync(envPath, `${k}=${v}\n`);

const env = readEnv();
const opKey = PrivateKey.fromStringECDSA(env.HEDERA_OPERATOR_PRIVATE_KEY);
const opEvm = opKey.publicKey.toEvmAddress();
const opId =
  env.HEDERA_OPERATOR_ACCOUNT_ID ??
  (await (await fetch(`https://testnet.mirrornode.hedera.com/api/v1/accounts/0x${opEvm}`)).json()).account;
if (!env.HEDERA_OPERATOR_ACCOUNT_ID) save("HEDERA_OPERATOR_ACCOUNT_ID", opId);
console.log(`operator ${opId}`);

const client = Client.forTestnet().setOperator(AccountId.fromString(opId), opKey);

// Initial HBAR per role (for association and HCS fees; x402 fees are paid by the facilitator).
const ROLES: Record<string, number> = Object.fromEntries(
  Object.entries({ BUYER: 1.5, AUDITOR: 2.5, WEATHER: 0, COAST: 0, BAD: 0 }).filter(([r]) => (process.env.ROLES ?? "BUYER,AUDITOR,WEATHER,COAST,BAD").split(",").includes(r)),
);

for (const [role, hbar] of Object.entries(ROLES)) {
  const idName = `HEDERA_${role}_ACCOUNT_ID`;
  const key = PrivateKey.fromStringECDSA(readEnv()[`HEDERA_${role}_PRIVATE_KEY`]);
  let id = readEnv()[idName];
  if (!id) {
    const rx = await (
      await new AccountCreateTransaction()
        .setECDSAKeyWithAlias(key)
        .setInitialBalance(new Hbar(hbar))
        .setMaxAutomaticTokenAssociations(-1)
        .execute(client)
    ).getReceipt(client);
    id = rx.accountId!.toString();
    save(idName, id);
  }
  // Explicit USDC association (ignore if already associated).
  const assocName = `HEDERA_${role}_USDC_ASSOCIATED`;
  if (!readEnv()[assocName]) {
    try {
      const tx = await new TokenAssociateTransaction()
        .setAccountId(id)
        .setTokenIds([USDC])
        .freezeWith(client)
        .sign(key);
      await (await tx.execute(client)).getReceipt(client);
    } catch (e) {
      if (!String(e).includes("TOKEN_ALREADY_ASSOCIATED")) throw e;
    }
    save(assocName, "1");
  }
  console.log(`${role.padEnd(8)} ${id}  (USDC associated)`);
}

if (!readEnv().HCS_TOPIC_ID) {
  const rx = await (
    await new TopicCreateTransaction().setTopicMemo("agentic-markets audit records").execute(client)
  ).getReceipt(client);
  save("HCS_TOPIC_ID", rx.topicId!.toString());
}
console.log(`HCS topic ${readEnv().HCS_TOPIC_ID}`);
client.close();
