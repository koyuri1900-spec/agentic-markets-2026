// ENS (Sepolia, ENSv2): the auditor discovers sellers from the parent name's records,
// and writes each seller's audit status back to its subname so any agent can see it.
import { createPublicClient, createWalletClient, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { addEnsContracts } from "@ensdomains/ensjs";
import { setRecords } from "@ensdomains/ensjs/wallet/v2";

const RPC = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
export const ENS_PARENT = process.env.ENS_REGISTERED ?? "mysteryshopper-x402.eth";
const pub = createPublicClient({ chain: sepolia, transport: http(RPC) });

export type EnsSeller = { name: string; capability: string; url: string; payTo: string; price: string; status: string; score?: string; method: string; body: string; operator: string };

const text = (name: string, key: string) => pub.getEnsText({ name: normalize(name), key }).then(v => v ?? "");

/** Lists sellers from the parent's `agentmarket.sellers` record, then reads each seller's own records. */
export async function discoverSellers(parent = ENS_PARENT): Promise<EnsSeller[]> {
  const list = (await text(parent, "agentmarket.sellers")).split(",").map(s => s.trim()).filter(Boolean);
  return Promise.all(
    list.map(async label => {
      const name = `${label}.${parent}`;
      const [capability, url, payTo, price, verdict, method, body, operator, score] = await Promise.all(
        ["agentmarket.capability", "agent-endpoint[web]", "agentmarket.payto", "agentmarket.price", "agentmarket.verdict", "agentmarket.method", "agentmarket.body", "agentmarket.operator", "agentmarket.score"].map(k => text(name, k)),
      );
      return { name, capability, url, payTo, price, status: verdict, score: score || undefined, method, body, operator } as EnsSeller;
    }),
  );
}

/** Writes the audit verdict, score and real cost on a seller's subname. Needs the name owner's Sepolia key.
 *  The verdict only informs buyers; it removes nobody. Buyers leave an overpriced seller on their own. */
export async function writeVerdict(name: string, verdict: string, score: number, effectivePriceUsdc?: number) {
  const pk = process.env.SEPOLIA_PRIVATE_KEY!;
  const account = privateKeyToAccount((pk.startsWith("0x") ? pk : `0x${pk}`) as Hex);
  const chain = addEnsContracts(sepolia);
  const wallet = createWalletClient({ account, chain, transport: http(RPC) });
  const hash = await setRecords(wallet, {
    name,
    resolverAddress: process.env.ENS_RESOLVER as Address,
    texts: [
      { key: "agentmarket.verdict", value: verdict },
      { key: "agentmarket.status", value: "" }, // replaced by agentmarket.verdict
      { key: "agentmarket.score", value: score.toFixed(3) },
      ...(effectivePriceUsdc ? [{ key: "agentmarket.effective-price", value: `${effectivePriceUsdc} USDC per good answer` }] : []),
      { key: "agentmarket.audited-by", value: `auditor.${ENS_PARENT}` },
    ],
  } as never);
  await createPublicClient({ chain, transport: http(RPC) }).waitForTransactionReceipt({ hash });
  return hash;
}
