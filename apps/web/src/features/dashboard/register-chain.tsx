"use client";
import { useState } from "react";
import { formatEther } from "ethers";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button, Card, Mono } from "@/components/ui";
import { api } from "@/services/api";
import { CHAIN_NAMES, registry, transact, walletError } from "@/lib/wallet";

interface Plan { chainId: number; contractAddress: string; wallet: string; units: { unitId: string; digest: string; productHash: string }[]; counts: Record<string, number> }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Registers a product's units in groups of 50. Each step can be retried; the draft is kept in the database. */
export function RegisterOnChain({ productId, onDone }: { productId: string; onDone: () => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [gas, setGas] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const args = (p: Plan) => [p.units.map((u) => u.digest), p.units.map((u) => u.productHash)];

  async function prepare() {
    setBusy(true); setError(""); setGas("");
    try {
      setMessage("Checking the server, wallet and network…");
      const next = await api<Plan>(`/products/${productId}/register`, { method: "POST" });
      setPlan(next);
      if (!next.units.length) {
        if (next.counts.PENDING) setError("A transaction is still awaiting confirmations. Check again shortly.");
        else { setDone(true); onDone(); }
        return;
      }
      const contract = await registry(next.chainId, next.contractAddress, next.wallet);
      if (!(await contract.getFunction("hasRole")(await contract.getFunction("MANUFACTURER_ROLE")(), next.wallet))) throw new Error("This wallet is not authorized on the contract yet. Ask an administrator.");
      const units = await contract.getFunction("registerProducts").estimateGas(...args(next));
      const fee = await contract.runner!.provider!.getFeeData();
      const price = fee.maxFeePerGas ?? fee.gasPrice ?? 0n;
      setGas(`${units.toString()} gas, up to about ${Number(formatEther(units * price)).toFixed(6)} ETH`);
    } catch (e) { setError(walletError(e)); }
    finally { setBusy(false); setMessage(""); }
  }

  async function send() {
    if (!plan) return;
    setBusy(true); setError("");
    try {
      setMessage("Approve the transaction in MetaMask…");
      const contract = await registry(plan.chainId, plan.contractAddress, plan.wallet);
      const tx = await transact(contract, "registerProducts", args(plan));
      const body = { txHash: tx.hash, unitIds: plan.units.map((u) => u.unitId) };
      // Tell the server at once so the transaction is tracked even if this page is closed.
      let status = "PENDING";
      for (let i = 0; i < 60 && status === "PENDING"; i++) {
        const r = await api<{ status: string; error?: string }>(`/products/${productId}/confirm`, { method: "POST", body });
        status = r.status;
        if (status === "FAILED") throw new Error(r.error || "The transaction failed. Your draft is saved; you can retry.");
        if (status === "PENDING") { setMessage(`Pending: ${tx.hash}. Waiting for confirmations…`); await wait(4000); }
      }
      if (status === "PENDING") throw new Error("Still pending. The server has the hash; press Check again later.");
      setPlan(null); setGas("");
      await prepare(); // next group, or completion
      onDone();
    } catch (e) { setError(walletError(e)); setPlan(null); }
    finally { setBusy(false); setMessage(""); }
  }

  if (done) return <Card className="border-ok/50 bg-ok/10"><p className="flex items-center gap-2 font-medium text-ok-fg"><CheckCircle2 className="size-5" />Registration complete</p><p className="mt-1 text-sm">The server verified the transaction. Barcodes are ready to download and print below.</p></Card>;
  return (
    <Card className="space-y-3 border-primary/40">
      <h2 className="font-semibold">Blockchain registration</h2>
      {plan && plan.units.length > 0 && (
        <dl className="space-y-2 text-sm">
          <div><dt className="text-muted">Network</dt><dd>{CHAIN_NAMES[plan.chainId]}</dd></div>
          <div><dt className="text-muted">Approved wallet</dt><dd><Mono>{plan.wallet}</Mono></dd></div>
          <div><dt className="text-muted">Units in this transaction</dt><dd>{plan.units.length}</dd></div>
          <div><dt className="text-muted">First product hash</dt><dd><Mono>{plan.units[0]!.productHash}</Mono></dd></div>
          {gas && <div><dt className="text-muted">Estimated cost</dt><dd>{gas}</dd></div>}
        </dl>
      )}
      {message && <p role="status" className="flex gap-2 text-sm break-all"><Loader2 className="size-4 shrink-0 animate-spin" />{message}</p>}
      {error && <p role="alert" className="text-sm text-bad-fg">{error}</p>}
      <div className="flex gap-2">
        <Button variant={gas ? "outline" : "default"} onClick={() => void prepare()} disabled={busy}>{error ? "Check again" : "Connect MetaMask and estimate"}</Button>
        {gas && plan && <Button onClick={() => void send()} loading={busy}>Sign and register {plan.units.length} units</Button>}
      </div>
    </Card>
  );
}
