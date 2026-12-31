"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApi } from "@/hooks/use-api";
import { Card, Empty, ErrorState, Input, Loading, Select } from "@/components/ui";
import { label } from "@/lib/utils";

type Point = { label: string; value: number };
const COLORS: Record<string, string> = { VERIFIED: "#10b981", DUPLICATE: "#f59e0b", FAILED: "#ef4444", REVOKED: "#991b1b", PENDING: "#2563eb", UNAVAILABLE: "#94a3b8" };

const iso = (d: Date) => d.toISOString().slice(0, 10);
export function useRange() {
  const [preset, setPreset] = useState("30");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [now] = useState(() => new Date());
  const from = preset === "custom" ? custom.from : iso(new Date(now.getTime() - (preset === "today" ? 0 : Number(preset) - 1) * 86_400_000));
  const to = preset === "custom" ? custom.to : iso(now);
  const query = new URLSearchParams(Object.entries({ from, to }).filter(([, v]) => v)).toString();
  const control = (
    <div className="flex flex-wrap gap-2">
      <Select aria-label="Date range" className="w-40" value={preset} onChange={(e) => setPreset(e.target.value)}>
        <option value="today">Today</option><option value="7">Last 7 Days</option><option value="30">Last 30 Days</option><option value="custom">Custom Date Range</option>
      </Select>
      {preset === "custom" && (["from", "to"] as const).map((k) => <Input key={k} type="date" aria-label={`${k} date`} className="w-38" value={custom[k]} onChange={(e) => setCustom({ ...custom, [k]: e.target.value })} />)}
    </div>
  );
  return { query, control };
}

export function Stats({ query, admin }: { query: string; admin?: boolean }) {
  const { data, error, loading, reload } = useApi<Record<string, number>>(`/analytics/overview?${query}`);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  const cards: [string, string][] = [["products", "Total Registered Products"], ["confirmed", "Confirmed Blockchain Records"], ["scans", "Total Scans"], ["verified", "Verified Scans"], ["alerts", "Duplicate Alerts"], ["revoked", "Revoked Products"], ...(admin ? [["users", "Users"], ["pendingApplications", "Pending Applications"], ["openReports", "Open Reports"]] as [string, string][] : [])];
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map(([k, t]) => <Card key={k} className="p-4"><p className="text-xs text-muted">{t}</p><p className="mt-1 text-2xl font-semibold tabular-nums" data-testid={`stat-${k}`}>{data[k] ?? 0}</p></Card>)}
      </div>
      <p className="mt-2 text-xs text-muted">Scan and alert figures follow the date filter. Product, unit, user and report totals are all-time.</p>
    </>
  );
}

function Chart({ title, data, horizontal, donut }: { title: string; data: Point[]; horizontal?: boolean; donut?: boolean }) {
  return (
    <Card>
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {!data.length ? <Empty title="No data for this period" /> : (
        <div className="h-64" role="img" aria-label={`${title}: ${data.map((d) => `${label(d.label)} ${d.value}`).join(", ")}`}>
          <ResponsiveContainer width="100%" height="100%">
            {donut ? (
              <PieChart><Pie data={data} dataKey="value" nameKey="label" innerRadius="55%" outerRadius="80%">{data.map((d) => <Cell key={d.label} fill={COLORS[d.label] ?? "#2563eb"} />)}</Pie><Tooltip formatter={(v, n) => [v, label(n)]} /><Legend formatter={(v, _e, i) => `${label(v)}: ${data[i ?? 0]?.value ?? 0}`} /></PieChart>
            ) : (
              <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ left: horizontal ? 12 : -20 }}>
                <CartesianGrid strokeOpacity={0.15} vertical={false} />
                {horizontal ? <><XAxis type="number" allowDecimals={false} fontSize={11} /><YAxis type="category" dataKey="label" width={110} fontSize={11} tickFormatter={(v: string) => label(v)} /></>
                  : <><XAxis dataKey="label" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /></>}
                <Tooltip cursor={{ fillOpacity: 0.08 }} contentStyle={{ color: "#0b1220" }} />
                <Bar dataKey="value" name="Count" fill="#2563eb" radius={3} maxBarSize={36} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

export function Charts({ query }: { query: string }) {
  const scans = useApi<{ daily: Point[]; status: Point[]; platforms: Point[]; top: Point[] }>(`/analytics/scans?${query}`);
  const products = useApi<{ monthly: Point[] }>(`/analytics/products?${query}`);
  const error = scans.error || products.error;
  if (error) return <ErrorState message={error.message} onRetry={() => { scans.reload(); products.reload(); }} />;
  if (!scans.data || !products.data || scans.loading || products.loading) return <Loading />;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Chart title="Daily verification activity" data={scans.data.daily} />
      <Chart title="Monthly product registrations" data={products.data.monthly} />
      <Chart title="Verification status distribution" data={scans.data.status} donut />
      <Chart title="Most scanned products" data={scans.data.top} horizontal />
      <Chart title="Platform-wise scan distribution" data={scans.data.platforms} horizontal />
    </div>
  );
}
