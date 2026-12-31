"use client";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { Badge, Button, Loading, Mono, PageHeader } from "@/components/ui";
import { useSession } from "@/lib/auth-client";
import { fmtDateTime, label } from "@/lib/utils";

export function History() {
  const { data, isPending } = useSession();
  return (
    <div className="mx-auto max-w-5xl px-4 pt-10">
      <PageHeader title="My verification history" text="Scans you made while signed in.">
        {(data?.user as { role?: string } | undefined)?.role === "CUSTOMER" && <Button asChild variant="outline"><Link href="/dashboard/profile">Apply as manufacturer</Link></Button>}
      </PageHeader>
      {isPending ? <Loading /> : !data ? <Button asChild><Link href="/login">Log in to see your history</Link></Button> : (
        <DataTable path="/scans/history?scope=mine" empty="You have not verified any products yet" statuses={["VERIFIED", "DUPLICATE", "FAILED", "REVOKED", "PENDING", "UNAVAILABLE"]}
          columns={[{ key: "code", label: "Code", render: (r) => <Mono>{String(r.code)}</Mono> }, { key: "product", label: "Product" }, { key: "result", label: "Result", render: (r) => <Badge value={r.result} /> }, { key: "platform", label: "Platform", render: (r) => (r.platform ? label(r.platform) : "Skipped") }, { key: "createdAt", label: "Time", render: (r) => fmtDateTime(r.createdAt) }]} />
      )}
    </div>
  );
}
