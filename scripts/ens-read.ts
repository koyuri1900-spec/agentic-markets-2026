// Reads agent records from ENS like any outside client would (plain viem, Sepolia universal resolver).
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
const pub = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com") });
const parent = process.argv[2] ?? "mysteryshopper-x402.eth";
for (const sub of ["auditor", "weather", "bad"]) {
  const name = normalize(`${sub}.${parent}`);
  const keys = ["agent-context", "agent-endpoint[web]", "agentmarket.capability", "agentmarket.payto", "agentmarket.price", "agentmarket.status"];
  const vals = await Promise.all(keys.map(key => pub.getEnsText({ name, key }).catch(e => `ERR ${(e as Error).message.slice(0, 60)}`)));
  console.log(name);
  keys.forEach((k, i) => vals[i] && console.log(`  ${k} = ${vals[i]}`));
}
