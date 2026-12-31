import { Contract, FetchRequest, Interface, JsonRpcProvider, Network } from "ethers";
import { registryAbi } from "@cs/shared";
import { env, isLocalChain, networkName } from "../config/env";
import { AppError } from "../utils/http";

export const iface = new Interface(registryAbi);
export class ChainUnavailable extends AppError {
  constructor(message = "The blockchain service is temporarily unavailable. Please try again.") { super(503, message, "CHAIN_UNAVAILABLE"); }
}

let rpcUrl = isLocalChain ? env.LOCAL_RPC_URL : env.SEPOLIA_RPC_URL!;
let cached: JsonRpcProvider | undefined;
/** Test hook: point the API at another RPC endpoint. */
export function setRpcUrl(url: string) { rpcUrl = url; cached = undefined; }

export function provider(): JsonRpcProvider {
  if (cached) return cached;
  const req = new FetchRequest(rpcUrl);
  req.timeout = 8000;
  // ethers retries HTTP 429 with backoff; the attempt limit stops a rate-limited call from hanging.
  req.setThrottleParams({ maxAttempts: 3, slotInterval: 300 });
  const network = Network.from(env.CHAIN_ID);
  cached = new JsonRpcProvider(req, network, { staticNetwork: network, cacheTimeout: -1 });
  return cached;
}

/** Any RPC problem becomes "unavailable", never a counterfeit verdict. */
export async function rpc<T>(fn: () => Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([fn(), new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("RPC timeout")), 10_000); })]);
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new ChainUnavailable();
  } finally { clearTimeout(timer); }
}

export function contractAddress(): string {
  if (!env.CONTRACT_ADDRESS) throw new ChainUnavailable("The smart contract address is not configured on the server.");
  return env.CONTRACT_ADDRESS;
}
const contract = () => new Contract(contractAddress(), iface, provider());

export interface ChainRecord { productHash: string; manufacturer: string; registeredAt: number; revokedAt: number }
export const getRecord = (digest: string) => rpc(async (): Promise<ChainRecord | null> => {
  const r = await contract().getFunction("getProduct")(digest);
  return r.registeredAt === 0n ? null
    : { productHash: r.productHash, manufacturer: r.manufacturer, registeredAt: Number(r.registeredAt), revokedAt: Number(r.revokedAt) };
});

export const isAuthorizedOnChain = (address: string) => rpc(async (): Promise<boolean> => {
  const c = contract();
  return c.getFunction("hasRole")(await c.getFunction("MANUFACTURER_ROLE")(), address);
});

export async function chainStatus() {
  const base = { chainId: env.CHAIN_ID, network: networkName, contractAddress: env.CONTRACT_ADDRESS ?? null, confirmationsRequired: env.CONFIRMATIONS };
  try {
    return await rpc(async () => {
      const [chainHex, block, code] = await Promise.all([
        provider().send("eth_chainId", []) as Promise<string>,
        provider().getBlockNumber(),
        env.CONTRACT_ADDRESS ? provider().getCode(env.CONTRACT_ADDRESS) : Promise.resolve("0x"),
      ]);
      return { ...base, reachable: Number(chainHex) === env.CHAIN_ID, block, contractDeployed: code !== "0x" };
    });
  } catch {
    return { ...base, reachable: false, block: null, contractDeployed: false };
  }
}

export interface TxCheck {
  state: "PENDING" | "FAILED" | "OK";
  error?: string;
  from?: string;
  blockNumber?: number;
  events: { name: string; args: Record<string, unknown> }[];
}

/** Independent receipt verification: chain, contract, sender, status, confirmations and events. */
export async function checkTransaction(hash: string, expectedFrom?: string): Promise<TxCheck> {
  const address = contractAddress().toLowerCase();
  const { tx, receipt, head, chain } = await rpc(async () => {
    const [chain, tx, receipt, head] = await Promise.all([
      provider().send("eth_chainId", []) as Promise<string>,
      provider().getTransaction(hash), provider().getTransactionReceipt(hash), provider().getBlockNumber(),
    ]);
    return { chain: Number(chain), tx, receipt, head };
  });
  if (chain !== env.CHAIN_ID) throw new ChainUnavailable("The RPC endpoint is on the wrong network.");
  if (!tx) return { state: "PENDING", events: [] }; // not yet visible to this node
  if (tx.to?.toLowerCase() !== address) return { state: "FAILED", error: "Transaction was sent to a different contract", events: [] };
  if (expectedFrom && tx.from.toLowerCase() !== expectedFrom.toLowerCase())
    return { state: "FAILED", error: "Transaction was not sent by the expected wallet", events: [] };
  if (!receipt) return { state: "PENDING", from: tx.from, events: [] };
  if (receipt.status !== 1) return { state: "FAILED", error: "Transaction reverted on chain", from: tx.from, events: [] };
  if (head - receipt.blockNumber + 1 < env.CONFIRMATIONS) return { state: "PENDING", from: tx.from, events: [] };
  const events = receipt.logs
    .filter((l) => l.address.toLowerCase() === address)
    .flatMap((l) => {
      const p = iface.parseLog(l);
      return p ? [{ name: p.name, args: p.args.toObject() as Record<string, unknown> }] : [];
    });
  return { state: "OK", from: tx.from, blockNumber: receipt.blockNumber, events };
}
