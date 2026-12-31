"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { Logo } from "./brand";
import { ThemeToggle } from "./theme";
import { Button } from "./ui";
import { homeFor, signOut, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const links = [["/", "Home"], ["/verify", "Verify Product"], ["/how-it-works", "How It Works"], ["/manufacturers", "For Manufacturers"], ["/about", "About"]] as const;

export function Nav() {
  const path = usePathname();
  const { data, isPending } = useSession();
  const [open, setOpen] = useState(false);
  const account = isPending ? null : data ? (
    <>
      <Button asChild size="sm"><Link href={homeFor(data.user.role)}>{data.user.role === "CUSTOMER" ? "My scans" : "Dashboard"}</Link></Button>
      <Button size="sm" variant="ghost" onClick={async () => { await signOut(); window.location.assign("/"); }}>Logout</Button>
    </>
  ) : (
    <>
      <Button asChild size="sm" variant="ghost"><Link href="/login">Login</Link></Button>
      <Button asChild size="sm"><Link href="/register">Get Started</Link></Button>
    </>
  );
  const items = links.map(([href, text]) => (
    <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={path === href ? "page" : undefined}
      className={cn("rounded-md px-3 py-2 text-sm hover:bg-soft", path === href ? "font-medium text-fg" : "text-muted")}>{text}</Link>
  ));
  return (
    <header className="no-print sticky top-0 z-40 border-b border-line bg-bg/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4">
        <Logo />
        <nav className="ml-6 hidden gap-1 lg:flex" aria-label="Main">{items}</nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <div className="hidden gap-2 lg:flex">{account}</div>
          <Button variant="ghost" size="icon" className="lg:hidden" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}>{open ? <X className="size-5" /> : <Menu className="size-5" />}</Button>
        </div>
      </div>
      {open && <nav className="flex flex-col gap-1 border-t border-line p-3 lg:hidden" aria-label="Mobile">{items}<div className="mt-2 flex gap-2">{account}</div></nav>}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="no-print mt-24 border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3">
        <div className="space-y-2"><Logo /><p className="text-sm text-muted">Scan. Verify. Trust.</p></div>
        <div className="flex flex-col gap-2 text-sm">{links.map(([h, t]) => <Link key={h} href={h} className="text-muted hover:text-fg">{t}</Link>)}</div>
        <p className="text-sm text-muted">A verified record confirms that registered data is intact. It does not prove that the physical item carrying the barcode is genuine. Not affiliated with any marketplace.</p>
      </div>
    </footer>
  );
}
