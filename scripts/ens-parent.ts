// Publishes the list of sellers on the parent name, so agents can discover them from ENS alone.
import { createPublicClient, createWalletClient, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { addEnsContracts } from "@ensdomains/ensjs";
import { setRecords } from "@ensdomains/ensjs/wallet/v2";
const RPC = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const pk = process.env.SEPOLIA_PRIVATE_KEY!;
const account = privateKeyToAccount((pk.startsWith("0x") ? pk : `0x${pk}`) as Hex);
const chain = addEnsContracts(sepolia);
const wallet = createWalletClient({ account, chain, transport: http(RPC) });
const sellers = process.argv[2] ?? "weather,bad,h402-search,h402-extract";
const hash = await setRecords(wallet, {
  name: process.env.ENS_REGISTERED!,
  resolverAddress: process.env.ENS_RESOLVER as Address,
  texts: [
    { key: "agentmarket.sellers", value: sellers },
    { key: "agentmarket.auditor", value: `auditor.${process.env.ENS_REGISTERED}` },
    { key: "agent-context", value: "Directory of x402 seller agents audited by a mystery-shopper agent. Seller status is written back by the auditor." },
  ],
} as never);
await createPublicClient({ chain, transport: http(RPC) }).waitForTransactionReceipt({ hash });
console.log(`parent records set: sellers=${sellers}`);
