// ENSv2 on Sepolia: deploys our resolver and subregistry, registers the parent .eth name,
// creates one subname per agent, and writes agent text records (ENSIP-26 style + our own keys).
// Each finished step is remembered in .env, so the script can be re-run safely.
import { readFileSync, appendFileSync } from "node:fs";
import { createPublicClient, createWalletClient, encodeFunctionData, http, parseAbi, parseEventLogs, toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { addEnsContracts } from "@ensdomains/ensjs";
import { getChainContractAddress } from "@ensdomains/ensjs/contracts";
import { commitName, registerName } from "@ensdomains/ensjs/wallet";
import { createSubname, deploySubregistry, deployVerifiableProxy, setRecords } from "@ensdomains/ensjs/wallet/v2";
import { RESOLVER_ALL_ROLES, encodeRoleBitmap } from "@ensdomains/ensjs/utils/v2";
import { permissionedResolverInitializeSnippet } from "@ensdomains/ensjs-abi/v2/permissionedResolver";
import { proxyDeployedEventSnippet } from "@ensdomains/ensjs-abi/v2/verifiableFactory";

const envPath = new URL("../.env", import.meta.url);
const readEnv = () => Object.fromEntries(readFileSync(envPath, "utf8").split(/\r?\n/).filter(l => /^[A-Z0-9_]+=/.test(l)).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const save = (k: string, v: string) => appendFileSync(envPath, `${k}=${v}\n`);
let env = readEnv();

const RPC = env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const chain = addEnsContracts(sepolia);
const pk = env.SEPOLIA_PRIVATE_KEY.startsWith("0x") ? env.SEPOLIA_PRIVATE_KEY : `0x${env.SEPOLIA_PRIVATE_KEY}`;
const account = privateKeyToAccount(pk as Hex);
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ account, chain, transport: http(RPC) });
const wait = async (hash: Hex) => {
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`tx failed ${hash}`);
  return r;
};
const c = (name: string) => getChainContractAddress({ client: pub, contract: name as never }) as Address;
const FACTORY = c("ensVerifiableFactory");
const proxyFrom = (r: Awaited<ReturnType<typeof wait>>) => parseEventLogs({ abi: proxyDeployedEventSnippet, logs: r.logs })[0]!.args.proxyAddress as Address;

const LABEL = env.ENS_LABEL ?? "mysteryshopper-x402";
const PARENT = `${LABEL}.eth`;
console.log(`wallet ${account.address}  name ${PARENT}`);

// A) our own PermissionedResolver (we hold every role on it)
if (!env.ENS_RESOLVER) {
  const callData = encodeFunctionData({ abi: permissionedResolverInitializeSnippet, functionName: "initialize", args: [[{ account: account.address, roleBitmap: RESOLVER_ALL_ROLES }], []] });
  const r = await wait(await deployVerifiableProxy(wallet, { factoryAddress: FACTORY, implAddress: c("ensPermissionedResolverImpl"), callData }));
  save("ENS_RESOLVER", proxyFrom(r));
  env = readEnv();
}
console.log(`resolver ${env.ENS_RESOLVER}`);

// B) our own subregistry (holds the agent subnames)
if (!env.ENS_SUBREGISTRY) {
  const r = await wait(await deploySubregistry(wallet, { factoryAddress: FACTORY, implAddress: c("ensUserRegistryImpl") }));
  save("ENS_SUBREGISTRY", proxyFrom(r));
  env = readEnv();
}
console.log(`subregistry ${env.ENS_SUBREGISTRY}`);

// C) register the parent name (commit, wait 60s+, register). Fee is paid in Sepolia mock USDC, minted for free.
if (!env.ENS_REGISTERED) {
  const usdc = c("usdc");
  const registrar = c("ensEthRegistrar");
  const erc20 = parseAbi(["function mint(address,uint256)", "function approve(address,uint256) returns (bool)"]);
  await wait(await wallet.writeContract({ address: usdc, abi: erc20, functionName: "mint", args: [account.address, 100_000_000n] }));
  await wait(await wallet.writeContract({ address: usdc, abi: erc20, functionName: "approve", args: [registrar, 100_000_000n] }));
  const params = {
    label: LABEL,
    owner: account.address,
    duration: 31_536_000,
    secret: toHex(crypto.getRandomValues(new Uint8Array(32))),
    resolverAddress: env.ENS_RESOLVER as Address,
    subregistryAddress: env.ENS_SUBREGISTRY as Address,
    paymentToken: usdc,
  };
  await wait(await commitName(wallet, params));
  console.log("committed; waiting 70s before register...");
  await new Promise(r => setTimeout(r, 70_000));
  await wait(await registerName(wallet, params));
  save("ENS_REGISTERED", PARENT);
  env = readEnv();
}
console.log(`registered ${PARENT}`);

// D) subnames for each agent, and E) their records
const ownerRoles = encodeRoleBitmap(["ROLE_SET_RESOLVER", "ROLE_SET_SUBREGISTRY", "ROLE_CAN_TRANSFER_ADMIN"] as never);
const AGENTS: Record<string, { context: string; texts: Record<string, string> }> = {
  auditor: {
    context: "Mystery-shopper auditor for x402 sellers. Pays sellers, grades answers against independent measurements, publishes paid audits on Hedera HCS, sells trust reports.",
    texts: { "agent-endpoint[web]": env.PUBLIC_URL ?? "http://localhost:4200/", "agentmarket.role": "auditor", "agentmarket.report.price": "0.002 USDC", "agentmarket.hedera.account": env.HEDERA_AUDITOR_ACCOUNT_ID, "agentmarket.hcs.topic": env.HCS_TOPIC_ID },
  },
  weather: {
    context: "Weather seller: current temperature and wind for a coordinate, sold per request via x402.",
    texts: { "agent-endpoint[web]": env.PUBLIC_URL ? `${env.PUBLIC_URL}s/weather/weather` : "http://localhost:4101/weather", "agentmarket.capability": "weather", "agentmarket.price": "0.001 USDC", "agentmarket.payto": env.HEDERA_WEATHER_ACCOUNT_ID, "agentmarket.network": "hedera:testnet" },
  },
  bad: {
    context: "Cheap weather seller (deliberately unreliable test seller).",
    texts: { "agent-endpoint[web]": env.PUBLIC_URL ? `${env.PUBLIC_URL}s/bad/weather` : "http://localhost:4103/weather", "agentmarket.capability": "weather", "agentmarket.price": "0.0005 USDC", "agentmarket.payto": env.HEDERA_BAD_ACCOUNT_ID ?? env.HEDERA_OPERATOR_ACCOUNT_ID, "agentmarket.network": "hedera:testnet" },
  },
  // Sellers run by other teams (found in the h402 marketplace / its facilitator's x402 bazaar).
  // We list them in our directory so buyers can find them and see our audit verdict next to them.
  "h402-search": {
    context: "Knowledge search over Hedera and x402 docs, sold per call via x402. Operated by the h402 team (not us); listed and audited by auditor.mysteryshopper-x402.eth.",
    texts: { "agent-endpoint[web]": "https://supplier.h402.007575.xyz/search", "agentmarket.method": "POST", "agentmarket.capability": "search", "agentmarket.price": "0.01 USDC", "agentmarket.payto": "0.0.11734922", "agentmarket.network": "hedera:testnet", "agentmarket.operator": "h402 (another team)" },
  },
  "h402-extract": {
    context: "Structured field extraction from documents, sold per call via x402. Operated by the h402 team (not us); listed and audited by auditor.mysteryshopper-x402.eth.",
    texts: { "agent-endpoint[web]": "https://supplier.h402.007575.xyz/extract", "agentmarket.method": "POST", "agentmarket.capability": "extract", "agentmarket.price": "0.01 USDC", "agentmarket.payto": "0.0.11734922", "agentmarket.network": "hedera:testnet", "agentmarket.operator": "h402 (another team)" },
  },
};
for (const [sub, a] of Object.entries(AGENTS)) {
  const key = `ENS_SUB_${sub.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`; // env names cannot contain "-"
  if (!env[key]) {
    try {
      await wait(await createSubname(wallet, { registryAddress: env.ENS_SUBREGISTRY as Address, label: sub, owner: account.address, subregistryAddress: "0x0000000000000000000000000000000000000000", resolverAddress: env.ENS_RESOLVER as Address, roleBitmap: ownerRoles }));
    } catch (e) { console.log(`${sub}: already registered, keeping it (${(e as Error).message.split(String.fromCharCode(10))[0]})`); }
    save(key, `${sub}.${PARENT}`);
  }
  const texts = [{ key: "agent-context", value: a.context }, ...Object.entries(a.texts).filter(([, v]) => v).map(([key, value]) => ({ key, value: value! }))];
  await wait(await setRecords(wallet, { name: `${sub}.${PARENT}`, resolverAddress: env.ENS_RESOLVER as Address, texts } as never));
  console.log(`${sub}.${PARENT}: ${texts.length} text records set`);
}
