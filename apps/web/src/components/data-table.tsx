"use client";
import { useState } from "react";
import { ArrowDownUp, Download, Search } from "lucide-react";
import { apiUrl, type Page } from "@/services/api";
import { useApi } from "@/hooks/use-api";
import { Button, Empty, ErrorState, Input, Loading, Select } from "./ui";

export type Row = Record<string, unknown> & { id: string };
export interface Column { key: string; label: string; render?: (row: Row) => React.ReactNode; sort?: boolean }

export function DataTable({ path, columns, statuses, actions, empty, search = true, reloadKey }: {
  path: string; columns: Column[]; statuses?: readonly string[]; actions?: (row: Row, reload: () => void) => React.ReactNode; empty: string; search?: boolean; reloadKey?: number;
}) {
  const [f, setF] = useState({ q: "", status: "", from: "", to: "", page: 1, sort: "", order: "desc" });
  const [term, setTerm] = useState("");
  const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== "").map(([k, v]) => [k, String(v)])).toString();
  const sep = path.includes("?") ? "&" : "?";
  const { data, error, loading, reload } = useApi<Page<Row>>(`${path}${sep}${query}${reloadKey ? `&r=${reloadKey}` : ""}`);
  const set = (patch: Partial<typeof f>) => setF((s) => ({ ...s, page: 1, ...patch }));
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const cell = (row: Row, c: Column) => (c.render ? c.render(row) : String(row[c.key] ?? "-"));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        {search && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); set({ q: term }); }}>
          <Input aria-label="Search" placeholder="Search" className="w-44" value={term} onChange={(e) => setTerm(e.target.value)} />
          <Button type="submit" variant="outline" size="icon" aria-label="Run search"><Search className="size-4" /></Button>
        </form>}
        {statuses && <Select aria-label="Filter by status" className="w-44" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">All statuses</option>{statuses.map((s) => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}</Select>}
        <label className="text-xs text-muted">From<Input type="date" className="w-38" value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="text-xs text-muted">To<Input type="date" className="w-38" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <Button variant="outline" size="icon" aria-label={`Sort ${f.order === "desc" ? "oldest" : "newest"} first`} onClick={() => set({ order: f.order === "desc" ? "asc" : "desc" })}><ArrowDownUp className="size-4" /></Button>
        <Button asChild variant="outline" className="ml-auto"><a href={apiUrl(`${path}${sep}${query}&format=csv`)} download><Download className="size-4" />Export CSV</a></Button>
      </div>
      {error ? <ErrorState message={error.message} onRetry={reload} /> : loading || !data ? <Loading /> : !data.items.length ? <Empty title={empty} /> : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border border-line bg-card md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs text-muted"><tr>
                {columns.map((c) => <th key={c.key} className="px-3 py-2.5 font-medium">{c.sort ? <button className="cursor-pointer underline-offset-2 hover:underline" onClick={() => set({ sort: c.key, order: f.sort === c.key && f.order === "asc" ? "desc" : "asc" })}>{c.label}</button> : c.label}</th>)}
                {actions && <th className="px-3 py-2.5 font-medium">Actions</th>}
              </tr></thead>
              <tbody className="divide-y divide-line">{data.items.map((row) => (
                <tr key={row.id}>{columns.map((c) => <td key={c.key} className="max-w-64 px-3 py-2.5 align-top break-words">{cell(row, c)}</td>)}{actions && <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{actions(row, reload)}</div></td>}</tr>
              ))}</tbody>
            </table>
          </div>
          <ul className="space-y-3 md:hidden">{data.items.map((row) => (
            <li key={row.id} className="rounded-xl border border-line bg-card p-4">
              <dl className="space-y-2">{columns.map((c) => <div key={c.key} className="flex justify-between gap-3 text-sm"><dt className="text-muted">{c.label}</dt><dd className="min-w-0 text-right break-words">{cell(row, c)}</dd></div>)}</dl>
              {actions && <div className="mt-3 flex flex-wrap gap-2">{actions(row, reload)}</div>}
            </li>
          ))}</ul>
          <div className="flex items-center justify-between text-sm text-muted">
            <span>{data.total} record{data.total === 1 ? "" : "s"}, page {data.page} of {pages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={f.page <= 1} onClick={() => setF((s) => ({ ...s, page: s.page - 1 }))}>Previous</Button>
              <Button variant="outline" size="sm" disabled={f.page >= pages} onClick={() => setF((s) => ({ ...s, page: s.page + 1 }))}>Next</Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
