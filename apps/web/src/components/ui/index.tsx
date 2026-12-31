"use client";
/* shadcn/ui-style primitives (cva + Radix), owned by this project. */
import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, Inbox, Loader2, X } from "lucide-react";
import { cn, label } from "@/lib/utils";

const button = cva("inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer whitespace-nowrap", {
  variants: {
    variant: {
      default: "bg-primary text-white hover:bg-blue-700",
      outline: "border border-line bg-card hover:bg-soft",
      ghost: "hover:bg-soft",
      danger: "bg-red-600 text-white hover:bg-red-700",
    },
    size: { default: "h-10 px-4", sm: "h-8 px-3", lg: "h-12 px-6 text-base", icon: "size-10" },
  },
  defaultVariants: { variant: "default", size: "default" },
});
export function Button({ className, variant, size, asChild, loading, children, disabled, ...p }: React.ComponentProps<"button"> & VariantProps<typeof button> & { asChild?: boolean; loading?: boolean }) {
  const cls = cn(button({ variant, size }), className);
  if (asChild) return <Slot className={cls} {...p}>{children}</Slot>;
  return <button type="button" className={cls} disabled={disabled || loading} {...p}>{loading && <Loader2 className="size-4 animate-spin" aria-hidden />}{children}</button>;
}

export const Card = ({ className, ...p }: React.ComponentProps<"div">) => <div className={cn("rounded-xl border border-line bg-card p-5", className)} {...p} />;

const control = "w-full rounded-lg border border-line bg-card px-3 text-sm placeholder:text-muted/70 aria-invalid:border-bad";
export function Field({ label: text, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactElement<Record<string, unknown>> }) {
  const id = React.useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">{text}</label>
      {React.cloneElement(children, { id, "aria-invalid": Boolean(error) || undefined, "aria-describedby": error || hint ? `${id}-m` : undefined })}
      {(error || hint) && <p id={`${id}-m`} className={cn("text-xs", error ? "text-bad-fg" : "text-muted")}>{error || hint}</p>}
    </div>
  );
}
export const Input = ({ className, ...p }: React.ComponentProps<"input">) => <input className={cn(control, "h-10", className)} {...p} />;
export const Textarea = ({ className, ...p }: React.ComponentProps<"textarea">) => <textarea rows={3} className={cn(control, "py-2", className)} {...p} />;
export const Select = ({ className, ...p }: React.ComponentProps<"select">) => <select className={cn(control, "h-10", className)} {...p} />;

const TONES: Record<string, string> = {
  ok: "bg-ok/12 text-ok-fg", warn: "bg-warn/15 text-warn-fg", bad: "bg-bad/12 text-bad-fg", info: "bg-primary/12 text-link", muted: "bg-soft text-muted",
};
const TONE_OF: Record<string, string> = {
  CONFIRMED: "ok", APPROVED: "ok", VERIFIED: "ok", RESOLVED: "ok", ADMIN: "info", MANUFACTURER: "info",
  PENDING: "warn", PENDING_AUTHORIZATION: "warn", DUPLICATE: "warn", MEDIUM: "warn", OPEN: "warn", LOW: "info",
  FAILED: "bad", REVOKED: "bad", REJECTED: "bad", SUSPENDED: "bad", HIGH: "bad",
};
export const Badge = ({ value, className }: { value: unknown; className?: string }) =>
  <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", TONES[TONE_OF[String(value)] ?? "muted"], className)}>{label(value)}</span>;

export function Modal({ open, onClose, title, description, children }: { open: boolean; onClose: () => void; title: string; description?: string; children: React.ReactNode }) {
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/55" />
        <D.Content className="fixed top-1/2 left-1/2 z-50 max-h-[88vh] w-[min(92vw,32rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-line bg-card p-6 shadow-xl" {...(!description && { "aria-describedby": undefined })}>
          <D.Title className="pr-8 text-lg font-semibold">{title}</D.Title>
          {description && <D.Description className="mt-1 text-sm text-muted">{description}</D.Description>}
          <div className="mt-4">{children}</div>
          <D.Close className="absolute top-4 right-4 cursor-pointer rounded p-1 hover:bg-soft" aria-label="Close"><X className="size-4" /></D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cn("animate-pulse rounded-lg bg-soft", className)} />;
export const Loading = () => <div className="space-y-3" role="status" aria-label="Loading"><Skeleton className="h-10 w-1/3" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div>;
export const Empty = ({ title, children }: { title: string; children?: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line p-10 text-center">
    <Inbox className="size-7 text-muted" aria-hidden /><p className="font-medium">{title}</p><div className="text-sm text-muted">{children}</div>
  </div>
);
export const ErrorState = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-bad/40 bg-bad/5 p-8 text-center">
    <AlertTriangle className="size-7 text-bad-fg" aria-hidden /><p className="text-sm">{message}</p>
    {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>}
  </div>
);
export const PageHeader = ({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-2xl font-semibold">{title}</h1>{text && <p className="mt-1 max-w-2xl text-sm text-muted">{text}</p>}</div>
    <div className="flex gap-2">{children}</div>
  </div>
);
export const Mono = ({ children, className }: { children: React.ReactNode; className?: string }) => <span className={cn("font-mono text-xs break-all", className)}>{children}</span>;
