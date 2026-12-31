"use client";
import Link from "next/link";
import { useState } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { manufacturerProfileSchema } from "@cs/shared";
import { Badge, Button, Card, ErrorState, Field, Input, Loading, Mono, PageHeader, Select, Textarea } from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import { api } from "@/services/api";
import { authClient } from "@/lib/auth-client";
import { CHAIN_NAMES, getSigner, useWallet, walletError } from "@/lib/wallet";

export interface Manufacturer { companyName: string; registrationNumber: string; website: string | null; businessAddress: string; contactPhone: string; description: string | null; status: string; rejectionReason: string | null; wallet: { address: string | null; verifiedAt: string | null; authorizedAt: string | null } | null }

export function ApplicationStatus() {
  const { data, error } = useApi<Manufacturer>("/manufacturers/me");
  if (error?.code === "NO_PROFILE") return <Card className="mb-4">Start by <Link className="text-link underline" href="/dashboard/profile">completing your company profile</Link>.</Card>;
  if (!data || data.status === "APPROVED") return null;
  return (
    <Card className="mb-4 text-sm"><p className="flex items-center gap-2">Application <Badge value={data.status} /></p>
      <p className="mt-1 text-muted">{data.status === "PENDING" ? (data.wallet?.address ? "Waiting for an administrator to review it." : "Verify your wallet so an administrator can approve it.") : data.status === "PENDING_AUTHORIZATION" ? "Approved in review. Waiting for the on-chain authorization to confirm." : data.rejectionReason || "Contact the administrator."}</p>
    </Card>
  );
}

export function Profile() {
  const { data, error, loading, reload } = useApi<Manufacturer>("/manufacturers/me");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (loading && !error) return <Loading />;
  if (error && error.code !== "NO_PROFILE") return <ErrorState message={error.message} onRetry={reload} />;
  const apply = !data || data.status === "REJECTED";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = manufacturerProfileSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) return setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
    setErrors({}); setBusy(true);
    try {
      await api(apply ? "/manufacturers/apply" : "/manufacturers/me", { method: apply ? "POST" : "PATCH", body: parsed.data });
      toast.success(apply ? "Application submitted" : "Profile saved");
      if (apply) window.location.assign("/dashboard/wallet"); else reload();
    } catch (err) { toast.error((err as Error).message); }
    finally { setBusy(false); }
  }
  const field = (name: keyof Manufacturer & string, text: string, locked = false) => (
    <Field label={text} error={errors[name]}><Input name={name} defaultValue={(data?.[name] as string) ?? ""} readOnly={locked} /></Field>
  );
  const locked = data?.status === "APPROVED";
  return (
    <>
      <PageHeader title="Company Profile" text={apply ? "Submit this to apply as a manufacturer." : undefined}>{data && <Badge value={data.status} />}</PageHeader>
      <Card><form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {field("companyName", "Company name", locked)}{field("registrationNumber", "Registration number", locked)}{field("website", "Website (https, optional)")}{field("contactPhone", "Contact phone")}
        <div className="sm:col-span-2">{field("businessAddress", "Business address")}</div>
        <div className="sm:col-span-2"><Field label="About the company (optional)" error={errors.description}><Textarea name="description" defaultValue={data?.description ?? ""} /></Field></div>
        <div><Button type="submit" loading={busy}>{apply ? "Submit application" : "Save changes"}</Button></div>
      </form></Card>
    </>
  );
}

export function WalletPanel() {
  const me = useApi<Manufacturer>("/manufacturers/me");
  const chain = useApi<{ chainId: number; reachable: boolean; contractDeployed: boolean; contractAddress: string | null }>("/blockchain/status");
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  if (me.error?.code === "NO_PROFILE") return <ErrorState message="Complete your company profile before linking a wallet." />;
  if (!me.data || !chain.data) return me.error || chain.error ? <ErrorState message={(me.error || chain.error)!.message} onRetry={() => { me.reload(); chain.reload(); }} /> : <Loading />;
  const verified = me.data.wallet?.address;

  async function prove() {
    setBusy(true);
    try {
      await wallet.connect();
      const signer = await getSigner(chain.data!.chainId);
      const { message } = await api<{ message: string }>("/wallet/challenge", { method: "POST", body: { address: await signer.getAddress() } });
      await api("/wallet/verify", { method: "POST", body: { signature: await signer.signMessage(message) } });
      toast.success("Wallet ownership verified"); me.reload();
    } catch (e) { toast.error(walletError(e)); }
    finally { setBusy(false); }
  }
  return (
    <>
      <PageHeader title="Wallet" text="MetaMask keeps your keys. This site never asks for a private key or recovery phrase." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3 text-sm">
          <h2 className="font-semibold">MetaMask</h2>
          {wallet.installed === false ? <p role="alert">MetaMask is not installed. <a className="text-link underline" href="https://metamask.io/download/" target="_blank" rel="noreferrer">Install it</a>, then reload this page.</p> : (
            <>
              <p>Account: <Mono>{wallet.account ?? "Not connected"}</Mono></p>
              <p>Network: {wallet.chainId ? CHAIN_NAMES[wallet.chainId] ?? `Chain ${wallet.chainId}` : "-"}</p>
              {wallet.chainId !== chain.data.chainId && wallet.account && <p className="text-warn-fg">Wrong network. You will be asked to switch to {CHAIN_NAMES[chain.data.chainId]}.</p>}
              <div className="flex flex-wrap gap-2">
                {wallet.account ? <Button variant="outline" onClick={() => void wallet.disconnect()}>Disconnect</Button> : <Button variant="outline" onClick={() => void wallet.connect().catch((e) => toast.error(walletError(e)))}>Connect</Button>}
                <Button loading={busy} onClick={() => void prove()}>Sign ownership proof</Button>
              </div>
            </>
          )}
        </Card>
        <Card className="space-y-2 text-sm">
          <h2 className="font-semibold">Registration status</h2>
          <p>Verified wallet: <Mono>{verified ?? "None"}</Mono></p>
          <p>On-chain authorization: <Badge value={me.data.status === "APPROVED" ? "APPROVED" : "PENDING"} /></p>
          <p>Contract: <Mono>{chain.data.contractAddress ?? "Not configured"}</Mono></p>
          <p>Server connection to chain: {chain.data.reachable && chain.data.contractDeployed ? "Working" : "Unavailable"}</p>
          {wallet.account && verified && wallet.account.toLowerCase() !== verified.toLowerCase() && <p className="text-warn-fg">The connected account differs from your verified wallet. Verifying a new wallet requires fresh approval.</p>}
        </Card>
      </div>
    </>
  );
}

export function Settings() {
  const { theme, setTheme } = useTheme();
  const [busy, setBusy] = useState(false);
  async function change(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setBusy(true);
    const r = await authClient.changePassword({ currentPassword: f.current!, newPassword: f.next!, revokeOtherSessions: true });
    setBusy(false);
    if (r.error) toast.error(r.error.message ?? "Could not change the password"); else { toast.success("Password changed. Other sessions were signed out."); form.reset(); }
  }
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-3xl gap-4 md:grid-cols-2">
        <Card><Field label="Appearance"><Select value={theme ?? "system"} onChange={(e) => setTheme(e.target.value)}><option value="system">Match device</option><option value="light">Light</option><option value="dark">Dark</option></Select></Field></Card>
        <Card><form onSubmit={change} className="space-y-3"><h2 className="font-semibold">Change password</h2>
          <Field label="Current password"><Input name="current" type="password" required autoComplete="current-password" /></Field>
          <Field label="New password"><Input name="next" type="password" required minLength={10} autoComplete="new-password" /></Field>
          <Button type="submit" loading={busy}>Change password</Button></form></Card>
      </div>
    </>
  );
}
