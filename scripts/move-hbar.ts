// Moves HBAR from one role's account to another (testnet budgeting). Usage: tsx scripts/move-hbar.ts FROM TO HBAR
import { readFileSync } from "node:fs";
import { AccountId, Client, Hbar, PrivateKey, TransferTransaction } from "@hiero-ledger/sdk";
const env = Object.fromEntries(readFileSync(new URL("../.env", import.meta.url), "utf8").split(/\r?\n/).filter(l => l.includes("=")).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const [from, to, amount] = process.argv.slice(2);
const fromId = env[`HEDERA_${from}_ACCOUNT_ID`], toId = env[`HEDERA_${to}_ACCOUNT_ID`];
const client = Client.forTestnet().setOperator(AccountId.fromString(fromId), PrivateKey.fromStringECDSA(env[`HEDERA_${from}_PRIVATE_KEY`]));
const rx = await (await new TransferTransaction().addHbarTransfer(fromId, new Hbar(-Number(amount))).addHbarTransfer(toId, new Hbar(Number(amount))).execute(client)).getReceipt(client);
console.log(`${from} -> ${to} ${amount} HBAR: ${rx.status}`);
client.close();
