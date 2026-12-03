// Moves testnet USDC between our own role accounts. Usage: tsx scripts/move-usdc.ts FROM TO USDC
import { readFileSync } from "node:fs";
import { AccountId, Client, PrivateKey, TransferTransaction } from "@hiero-ledger/sdk";
const USDC = "0.0.429274";
const env = Object.fromEntries(readFileSync(new URL("../.env", import.meta.url), "utf8").split(/\r?\n/).filter(l => l.includes("=")).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const [from, to, amount] = process.argv.slice(2);
const fromId = env[`HEDERA_${from}_ACCOUNT_ID`], toId = env[`HEDERA_${to}_ACCOUNT_ID`];
const units = Math.round(Number(amount) * 1e6);
const client = Client.forTestnet().setOperator(AccountId.fromString(fromId), PrivateKey.fromStringECDSA(env[`HEDERA_${from}_PRIVATE_KEY`]));
const rx = await (await new TransferTransaction().addTokenTransfer(USDC, fromId, -units).addTokenTransfer(USDC, toId, units).execute(client)).getReceipt(client);
console.log(`${from} -> ${to} ${amount} USDC: ${rx.status}`);
client.close();
