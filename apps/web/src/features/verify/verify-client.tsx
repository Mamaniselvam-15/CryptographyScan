"use client";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { PLATFORMS, PLATFORM_LABELS, type Platform, type VerifyResult } from "@cs/shared";
import { Button, Card, ErrorState, Field, Input, Select, Skeleton } from "@/components/ui";
import { api } from "@/services/api";
import { cn } from "@/lib/utils";
import { CameraScanner, ImageScanner } from "./scanner";
import { ResultView } from "./result";

type Method = "CAMERA" | "IMAGE" | "MANUAL";
const TABS: [Method, string][] = [["CAMERA", "Live Camera Scan"], ["IMAGE", "Upload Image"], ["MANUAL", "Enter Product ID"]];

/** One random ID per browser tab, used only to tell repeat scans apart. */
function sessionKey() {
  try {
    const existing = sessionStorage.getItem("cs-session");
    if (existing) return existing;
    const fresh = crypto.randomUUID();
    sessionStorage.setItem("cs-session", fresh);
    return fresh;
  } catch { return crypto.randomUUID(); }
}

export function VerifyClient() {
  const query = useSearchParams().get("platform");
  const [platform, setPlatform] = useState<Platform | null>(PLATFORMS.includes(query as Platform) ? (query as Platform) : null);
  const [method, setMethod] = useState<Method>("CAMERA");
  const [state, setState] = useState<{ step: "input" | "loading" | "result" | "error"; result?: VerifyResult; error?: string; retry?: boolean }>({ step: "input" });
  const last = useRef<{ code: string; method: Method; requestId: string } | null>(null);
  const busy = useRef(false);

  async function send() {
    const req = last.current;
    if (!req || busy.current) return;
    busy.current = true;
    setState({ step: "loading" });
    try {
      const result = await api<VerifyResult>("/verify", { method: "POST", body: { ...req, platform, sessionKey: sessionKey() } });
      setState({ step: "result", result });
    } catch (e) { setState({ step: "error", error: (e as Error).message, retry: true }); }
    finally { busy.current = false; }
  }
  function submit(code: string, m: Method) {
    if (!window.isSecureContext || !crypto.randomUUID) {
      return setState({ step: "error", error: "Open the HTTPS site or localhost to verify a product." });
    }
    const value = code.trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,100}$/.test(value)) return setState({ step: "error", error: `"${code.slice(0, 40)}" is not a CryptographyScan code. Codes contain only letters, numbers and hyphens.` });
    last.current = { code: value, method: m, requestId: crypto.randomUUID() };
    void send();
  }
  const again = () => { last.current = null; setState({ step: "input" }); };

  return (
    <div className="mx-auto max-w-xl px-4 pt-10">
      <h1 className="text-3xl font-semibold">Verify a product</h1>
      <p className="mt-1 mb-6 text-muted">No account needed.</p>
      {state.step === "loading" && <div role="status" className="space-y-3"><p className="text-sm text-muted">Checking the database and blockchain…</p><Skeleton className="h-40" /><Skeleton className="h-64" /></div>}
      {state.step === "error" && <div className="space-y-3"><ErrorState message={state.error!} onRetry={state.retry ? () => void send() : undefined} /><Button variant="outline" onClick={again}>Scan another product</Button></div>}
      {state.step === "result" && <ResultView result={state.result!} platform={platform} onRetry={() => { last.current!.requestId = crypto.randomUUID(); void send(); }} onAgain={again} />}
      {state.step === "input" && (
        <Card className="space-y-5">
          <Field label="Purchase platform (optional)">
            <Select value={platform ?? ""} onChange={(e) => setPlatform((e.target.value || null) as Platform | null)}>
              <option value="">Skip</option>{PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}
            </Select>
          </Field>
          <div role="tablist" aria-label="Verification method" className="grid grid-cols-3 gap-1 rounded-lg bg-soft p-1">
            {TABS.map(([m, t]) => <button key={m} role="tab" aria-selected={method === m} onClick={() => setMethod(m)} className={cn("cursor-pointer rounded-md px-2 py-2 text-xs font-medium sm:text-sm", method === m ? "bg-card shadow-sm" : "text-muted")}>{t}</button>)}
          </div>
          {method === "CAMERA" && <CameraScanner onCode={(c) => submit(c, "CAMERA")} />}
          {method === "IMAGE" && <ImageScanner onCode={(c) => submit(c, "IMAGE")} />}
          {method === "MANUAL" && (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit(String(new FormData(e.currentTarget).get("code")), "MANUAL"); }}>
              <Field label="Product ID or barcode value" hint="The text printed under the barcode, or the unit ID"><Input name="code" required autoCapitalize="characters" autoComplete="off" className="font-mono uppercase" /></Field>
              <Button type="submit" className="w-full">Check product</Button>
            </form>
          )}
        </Card>
      )}
    </div>
  );
}
