import Link from "next/link";

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight" aria-label="CryptographyScan home">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <path d="M16 2 4 6.5V15c0 7.4 5 12.7 12 15 7-2.3 12-7.6 12-15V6.5Z" fill="#2563eb" />
        <path d="M9 11v10M12 11v10M15.5 11v10M18 11v10M21.5 11v10M23.5 11v10" stroke="#fff" strokeWidth="1.3" />
        <path d="M7.5 16h17" stroke="#06b6d4" strokeWidth="2" />
      </svg>
      {!compact && <span>CryptographyScan</span>}
    </Link>
  );
}
