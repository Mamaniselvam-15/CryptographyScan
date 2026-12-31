"use client";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable, type Row } from "@/components/data-table";
import { Badge, Button, Card, ErrorState, Field, Input, Loading, Modal, Mono, PageHeader, Textarea } from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import { api } from "@/services/api";
import { registry, transact, walletError } from "@/lib/wallet";
import { useSession } from "@/lib/auth-client";
import { fmtDate } from "@/lib/utils";
import { Details } from "./tables";

interface Chain { chainId: number; contractAddress: string | null }

function ManufacturerActions({ row, reload }: { row: Row; reload: () => void }) {
  const [action, setAction] = useState<"approve" | "reject" | "suspend" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const chain = useApi<Chain>("/blockchain/status");
  const send = (body: object) => api<{ status: string }>(`/admin/manufacturers/${row.id}`, { method: "PATCH", body });
  const status = String(row.status);

  async function run() {
    setBusy(true);
    try {
      let r = await send({ action, reason });
      const needsChain = (action === "approve" && r.status === "PENDING_AUTHORIZATION") || (action === "suspend" && row.walletAddress && row.authorizedAt);
      if (needsChain) {
        const c = chain.data!;
        const contract = await registry(c.chainId, c.contractAddress!);
        const tx = await transact(contract, action === "approve" ? "authorizeManufacturer" : "removeManufacturer", [row.walletAddress]);
        toast.info("Transaction sent. Waiting for confirmation…");
        await tx.wait();
        r = await send({ action, reason, txHash: tx.hash });
      }
      toast.success(`Status: ${r.status.replaceAll("_", " ").toLowerCase()}`);
      setAction(null);
    } catch (e) { toast.error(walletError(e)); }
    finally { setBusy(false); reload(); }
  }
  return (
    <>
      <Details row={row} />
      {(status === "PENDING" || status === "PENDING_AUTHORIZATION" || status === "SUSPENDED") && <Button size="sm" disabled={!row.walletVerified} title={row.walletVerified ? undefined : "Waiting for wallet verification"} onClick={() => setAction("approve")}>{status === "PENDING_AUTHORIZATION" ? "Authorize" : "Approve"}</Button>}
      {status === "PENDING_AUTHORIZATION" && <Button size="sm" variant="outline" onClick={() => void send({ action: "sync" }).then(reload).catch((e: Error) => toast.error(e.message))}>Sync</Button>}
      {status === "PENDING" && <Button size="sm" variant="outline" onClick={() => setAction("reject")}>Reject</Button>}
      {status === "APPROVED" && <Button size="sm" variant="danger" onClick={() => setAction("suspend")}>Suspend</Button>}
      <Modal open={Boolean(action)} onClose={() => !busy && setAction(null)} title={`${action === "approve" ? "Approve" : action === "reject" ? "Reject" : "Suspend"} ${String(row.companyName)}?`}
        description={action === "approve" ? "If the wallet is not yet authorized, MetaMask will ask the contract administrator to sign." : action === "suspend" ? "Registration is blocked now; MetaMask then removes the wallet from the contract." : "The applicant can correct the details and apply again."}>
        <p className="text-sm">Wallet: <Mono>{String(row.walletAddress ?? "none")}</Mono></p>
        {action !== "approve" && <div className="mt-3"><Field label="Reason shown to the applicant"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field></div>}
        <Button className="mt-4 w-full" variant={action === "approve" ? "default" : "danger"} loading={busy} onClick={() => void run()}>Confirm</Button>
      </Modal>
    </>
  );
}

export const Approvals = () => (
  <>
    <PageHeader title="Manufacturer Approvals" text="Approval takes effect only when the smart contract reports the wallet as authorized." />
    <DataTable path="/admin/manufacturers" empty="No applications" statuses={["PENDING", "PENDING_AUTHORIZATION", "APPROVED", "REJECTED", "SUSPENDED"]}
      columns={[{ key: "companyName", label: "Company" }, { key: "email", label: "Email" }, { key: "registrationNumber", label: "Registration" }, { key: "walletVerified", label: "Wallet", render: (r) => (r.walletVerified ? "Verified" : "Not verified") }, { key: "status", label: "Status", render: (r) => <Badge value={r.status} /> }, { key: "createdAt", label: "Applied", render: (r) => fmtDate(r.createdAt) }]}
      actions={(r, reload) => <ManufacturerActions row={r} reload={reload} />} />
  </>
);

export function Users() {
  const me = useSession().data?.user.id;
  const [target, setTarget] = useState<{ row: Row; reload: () => void } | null>(null);
  return (
    <>
      <PageHeader title="User Management" text="Administrators are created only from the server command line." />
      <DataTable path="/admin/users" empty="No users" statuses={["ADMIN", "MANUFACTURER", "CUSTOMER"]}
        columns={[{ key: "name", label: "Name", sort: true }, { key: "email", label: "Email", sort: true }, { key: "role", label: "Role", render: (r) => <Badge value={r.role} /> }, { key: "disabled", label: "Access", render: (r) => (r.disabled ? "Disabled" : "Active") }, { key: "createdAt", label: "Joined", sort: true, render: (r) => fmtDate(r.createdAt) }]}
        actions={(row, reload) => <><Details row={row} />{row.id !== me && <Button size="sm" variant={row.disabled ? "default" : "outline"} onClick={() => setTarget({ row, reload })}>{row.disabled ? "Enable" : "Disable"}</Button>}</>} />
      <Modal open={Boolean(target)} onClose={() => setTarget(null)} title={target?.row.disabled ? "Enable account?" : "Disable account?"} description={String(target?.row.email ?? "")}>
        <Button className="w-full" variant={target?.row.disabled ? "default" : "danger"} onClick={async () => {
          try { await api(`/admin/users/${target!.row.id}`, { method: "PATCH", body: { disabled: !target!.row.disabled } }); toast.success("Saved"); target!.reload(); setTarget(null); }
          catch (e) { toast.error((e as Error).message); }
        }}>Confirm</Button>
      </Modal>
    </>
  );
}

const THRESHOLDS: Record<string, string> = {
  dedupeSeconds: "Ignore repeat callbacks within (seconds)", rapidCount: "Medium: scans in a short window", rapidMinutes: "Length of that window (minutes)", frequencyCount: "High: scans in 24 hours",
  sessionsMedium: "Medium: sessions in 24 hours", sessionsHigh: "High: sessions in 24 hours", platformsMedium: "Medium: different marketplaces", lowSessions: "Low: minimum sessions", lowScans: "Low: minimum total scans",
};
export function AdminSettings() {
  const { data, error, reload } = useApi<{ thresholds: Record<string, number> }>("/admin/settings");
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      <PageHeader title="Settings" text="Thresholds for the duplicate detection rules." />
      <Card><form className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        const body = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, Number(v)]));
        try { await api("/admin/settings", { method: "PUT", body }); toast.success("Thresholds saved"); reload(); } catch (err) { toast.error((err as Error).message); }
      }}>
        {Object.entries(THRESHOLDS).map(([k, t]) => <Field key={k} label={t}><Input name={k} type="number" min={1} max={1000} required defaultValue={data.thresholds[k]} /></Field>)}
        <div className="sm:col-span-2"><Button type="submit">Save thresholds</Button></div>
      </form></Card>
    </>
  );
}
