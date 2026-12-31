"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, LogOut, Menu, PanelLeft, type LucideIcon } from "lucide-react";
import { signOut, useSession } from "@/lib/auth-client";
import { useApi } from "@/hooks/use-api";
import { api } from "@/services/api";
import { cn, fmtDateTime } from "@/lib/utils";
import { Logo } from "./brand";
import { ThemeToggle } from "./theme";
import { Button, Loading, Modal } from "./ui";

export type NavItem = [slug: string, label: string, icon: LucideIcon];
interface Notes { unread: number; items: { id: string; title: string; body: string; link: string | null; createdAt: string; readAt: string | null }[] }

function Notifications() {
  const { data, reload } = useApi<Notes>("/notifications");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="icon" aria-label={`Notifications, ${data?.unread ?? 0} unread`} className="relative" onClick={() => { setOpen(true); reload(); }}>
        <Bell className="size-4" />{Boolean(data?.unread) && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-bad" />}
      </Button>
      <Modal open={open} title="Notifications" onClose={() => { setOpen(false); void api("/notifications/read", { method: "PATCH" }).then(reload); }}>
        {!data?.items.length ? <p className="text-sm text-muted">Nothing yet.</p> : (
          <ul className="divide-y divide-line">{data.items.map((n) => (
            <li key={n.id} className="py-3 text-sm"><p className={cn(!n.readAt && "font-semibold")}>{n.title}</p><p className="text-muted">{n.body}</p>
              <p className="text-xs text-muted">{fmtDateTime(n.createdAt)} {n.link && <Link href={n.link} className="text-link underline" onClick={() => setOpen(false)}>Open</Link>}</p></li>
          ))}</ul>
        )}
      </Modal>
    </>
  );
}

export function Shell({ base, items, roles, children }: { base: string; items: NavItem[]; roles: string[]; children: React.ReactNode }) {
  const path = usePathname();
  const { data, isPending } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const role = (data?.user as { role?: string } | undefined)?.role;
  const allowed = role && roles.includes(role);
  useEffect(() => {
    // Convenience redirect only; the API enforces permissions on every request.
    if (!isPending && !allowed) window.location.replace(data ? "/" : "/login");
  }, [isPending, allowed, data]);
  if (!allowed) return <div className="mx-auto max-w-xl p-8"><Loading /></div>;

  const nav = (
    <nav aria-label="Dashboard" className="flex flex-col gap-0.5 p-2">
      {items.map(([slug, text, Icon]) => {
        const href = slug ? `${base}/${slug}` : base;
        const active = slug ? path.startsWith(href) : path === base;
        return (
          <Link key={slug} href={href} title={text} aria-current={active ? "page" : undefined} onClick={() => setMobile(false)}
            className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-soft", active ? "bg-primary/12 font-medium text-link" : "text-muted")}>
            <Icon className="size-4 shrink-0" aria-hidden /><span className={cn(collapsed && "lg:sr-only")}>{text}</span>
          </Link>
        );
      })}
      <button onClick={async () => { await signOut(); window.location.assign("/"); }} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-soft">
        <LogOut className="size-4 shrink-0" aria-hidden /><span className={cn(collapsed && "lg:sr-only")}>Logout</span>
      </button>
    </nav>
  );
  return (
    <div className="flex min-h-screen">
      <aside className={cn("no-print sticky top-0 hidden h-screen shrink-0 overflow-y-auto border-r border-line bg-card lg:block", collapsed ? "w-16" : "w-60")}>
        <div className="flex h-16 items-center px-4"><Logo compact={collapsed} /></div>{nav}
      </aside>
      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-bg/95 px-4 backdrop-blur">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" aria-expanded={mobile} onClick={() => setMobile(!mobile)}><Menu className="size-5" /></Button>
          <Button variant="ghost" size="icon" className="hidden lg:inline-flex" aria-label="Collapse sidebar" aria-pressed={collapsed} onClick={() => setCollapsed(!collapsed)}><PanelLeft className="size-4" /></Button>
          <span className="lg:hidden"><Logo compact /></span>
          <span className="ml-auto hidden truncate text-sm text-muted sm:block">{data!.user.email}</span>
          <span className="ml-auto sm:ml-0"><Notifications /></span><ThemeToggle />
        </header>
        {mobile && <div className="no-print border-b border-line bg-card lg:hidden">{nav}</div>}
        <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
