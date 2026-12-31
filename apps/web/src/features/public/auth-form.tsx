"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Card, Field, Input } from "@/components/ui";
import { homeFor, signIn, signUp } from "@/lib/auth-client";

async function authError(status: number, message?: string) {
  if (status === 429) return "Too many attempts. Wait a minute before trying again.";
  if (status === 401) return "Check your email and password and try again.";
  if (status >= 500) {
    try {
      const url = new URL("/api/health", process.env.NEXT_PUBLIC_API_URL || window.location.origin);
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(4000) });
      if (response.status === 503 && (await response.json())?.data?.database === "down") {
        return "The database is unavailable. Please try again later.";
      }
    } catch { /* Health checks are best effort. */ }
    return "The sign-in service is unavailable. Please try again later.";
  }
  return message || "The request failed (HTTP " + status + "). Please try again.";
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const maker = useSearchParams().get("as") === "manufacturer";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError("");
    try {
      const r = mode === "login"
        ? await signIn.email({ email: f.email!, password: f.password! })
        : await signUp.email({ email: f.email!, password: f.password!, name: f.name! });
      if (r.error) { setError(await authError(r.error.status, r.error.message)); setBusy(false); return; }
      const role = (r.data.user as { role?: string }).role;
      window.location.assign(mode === "register" && maker ? "/dashboard/profile" : homeFor(role));
    } catch { setError("The server cannot be reached. Try again in a minute."); setBusy(false); }
  }
  return (
    <div className="mx-auto max-w-md px-4 pt-16">
      <Card className="p-7">
        <h1 className="text-2xl font-semibold">{mode === "login" ? "Log in" : maker ? "Create a manufacturer account" : "Create an account"}</h1>
        <p className="mt-1 text-sm text-muted">{mode === "login" ? "Manufacturers, administrators and customers use the same form." : maker ? "Your company profile comes next." : "Optional. It keeps a history of your scans."}</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === "register" && <Field label="Full name"><Input name="name" required maxLength={80} autoComplete="name" /></Field>}
          <Field label="Email"><Input name="email" type="email" required autoComplete="email" /></Field>
          <Field label="Password" hint={mode === "register" ? "At least 10 characters" : undefined}><Input name="password" type="password" required minLength={mode === "register" ? 10 : undefined} autoComplete={mode === "login" ? "current-password" : "new-password"} /></Field>
          {error && <p role="alert" className="text-sm text-bad-fg">{error}</p>}
          <Button type="submit" className="w-full" loading={busy}>{mode === "login" ? "Log in" : "Create account"}</Button>
        </form>
        <p className="mt-4 text-sm text-muted">{mode === "login" ? <>No account? <Link className="text-link underline" href="/register">Get started</Link></> : <>Already registered? <Link className="text-link underline" href="/login">Log in</Link></>}</p>
      </Card>
    </div>
  );
}
