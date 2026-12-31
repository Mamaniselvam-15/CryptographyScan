"use client";
import { useCallback, useEffect, useState } from "react";
import { BrowserProvider, Contract, type ContractTransactionResponse, type Eip1193Provider } from "ethers";
import { registryAbi } from "@cs/shared";

type Injected = Eip1193Provider & { on?: (e: string, f: (v: unknown) => void) => void; removeListener?: (e: string, f: (v: unknown) => void) => void };
declare global { interface Window { ethereum?: Injected } }

export const CHAIN_NAMES: Record<number, string> = { 11155111: "Ethereum Sepolia", 31337: "Local Hardhat (development)" };
const CHAINS: Record<number, object> = {
  11155111: { chainName: "Sepolia", nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://rpc.sepolia.org"], blockExplorerUrls: ["https://sepolia.etherscan.io"] },
  31337: { chainName: "Hardhat Local", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["http://127.0.0.1:8545"] },
};

export function walletError(e: unknown): string {
  const x = e as { code?: string | number; shortMessage?: string; message?: string; info?: { error?: { code?: number; message?: string } } };
  const inner = x.info?.error;
  if (x.code === 4001 || x.code === "ACTION_REJECTED" || inner?.code === 4001) return "You rejected the request in your wallet. Nothing was sent.";
  if (x.code === "INSUFFICIENT_FUNDS" || /insufficient funds/i.test(`${x.message} ${inner?.message}`)) return "This wallet does not have enough ETH for gas. Add test ETH from a Sepolia faucet and retry.";
  if (x.code === -32002) return "A wallet request is already open. Open MetaMask to continue.";
  if (x.code === "CALL_EXCEPTION") return "The contract rejected this transaction. Check that this wallet is authorized and the units are not already registered.";
  return x.shortMessage || x.message || "The wallet request failed.";
}

function injected(): Injected {
  if (!window.ethereum) throw new Error("MetaMask is not installed. Install the extension, or open this page in the MetaMask mobile browser.");
  return window.ethereum;
}

export async function ensureChain(chainId: number) {
  const eth = injected();
  const hex = `0x${chainId.toString(16)}`;
  if ((await eth.request({ method: "eth_chainId" })) === hex) return;
  try { await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] }); }
  catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId: hex, ...CHAINS[chainId] }] });
  }
  if ((await eth.request({ method: "eth_chainId" })) !== hex) throw new Error(`Switch your wallet to ${CHAIN_NAMES[chainId] ?? chainId} to continue.`);
}

export async function getSigner(chainId: number, expected?: string | null) {
  injected();
  await ensureChain(chainId);
  const signer = await new BrowserProvider(window.ethereum!, "any").getSigner();
  const address = await signer.getAddress();
  if (expected && address.toLowerCase() !== expected.toLowerCase()) throw new Error(`Switch MetaMask to the verified wallet ${expected}.`);
  return signer;
}

export async function registry(chainId: number, contractAddress: string, expected?: string | null) {
  const signer = await getSigner(chainId, expected);
  if ((await signer.provider.getCode(contractAddress)) === "0x") throw new Error("No contract exists at the configured address on this network.");
  return new Contract(contractAddress, registryAbi, signer);
}

export async function transact(contract: Contract, fn: string, args: unknown[]): Promise<ContractTransactionResponse> {
  return contract.getFunction(fn)(...args);
}

export function useWallet() {
  const [state, setState] = useState<{ account: string | null; chainId: number | null; installed: boolean | null }>({ account: null, chainId: null, installed: null });
  const refresh = useCallback(async () => {
    const eth = window.ethereum;
    if (!eth) return setState({ account: null, chainId: null, installed: false });
    const [accounts, chain] = await Promise.all([eth.request({ method: "eth_accounts" }), eth.request({ method: "eth_chainId" })]);
    setState({ account: (accounts as string[])[0] ?? null, chainId: Number(chain), installed: true });
  }, []);
  useEffect(() => {
    const changed = () => { void refresh(); };
    const t = setTimeout(changed, 0);
    window.ethereum?.on?.("accountsChanged", changed);
    window.ethereum?.on?.("chainChanged", changed);
    return () => { clearTimeout(t); window.ethereum?.removeListener?.("accountsChanged", changed); window.ethereum?.removeListener?.("chainChanged", changed); };
  }, [refresh]);
  const connect = useCallback(async () => { await injected().request({ method: "eth_requestAccounts" }); await refresh(); }, [refresh]);
  const disconnect = useCallback(async () => {
    // Older wallets lack wallet_revokePermissions; the site still forgets the account.
    await window.ethereum?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }).catch(() => undefined);
    setState((s) => ({ ...s, account: null }));
  }, []);
  return { ...state, connect, disconnect };
}
