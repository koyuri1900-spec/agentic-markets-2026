// Generates ECDSA keys for every Hedera role and appends them to .env.
// Private keys are written only to .env (git-ignored) and never printed.
import { readFileSync, appendFileSync } from "node:fs";
import { PrivateKey } from "@hiero-ledger/sdk";

const ROLES = ["OPERATOR", "BUYER", "AUDITOR", "WEATHER", "COAST", "BAD"] as const;
const envPath = new URL("../.env", import.meta.url);
const env = readFileSync(envPath, "utf8");

let added = "";
for (const role of ROLES) {
  const name = `HEDERA_${role}_PRIVATE_KEY`;
  if (env.includes(`${name}=`)) continue;
  const key = PrivateKey.generateECDSA();
  added += `${name}=${key.toStringRaw()}\n`;
}
if (added) appendFileSync(envPath, `\n${added}`);

// Show only public information.
const current = readFileSync(envPath, "utf8");
const op = current.match(/^HEDERA_OPERATOR_PRIVATE_KEY=(\w+)/m)?.[1];
if (!op) throw new Error("operator key missing");
const evm = PrivateKey.fromStringECDSA(op).publicKey.toEvmAddress();
console.log(added ? "Keys created and saved to .env." : "Keys already exist in .env (nothing changed).");
console.log(`Operator EVM address (send testnet HBAR here): 0x${evm}`);
