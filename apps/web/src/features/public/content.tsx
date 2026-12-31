import Link from "next/link";
import { Boxes, Fingerprint, History, Link2, ScanLine, ShieldAlert, ShieldCheck, Store, Wallet, XCircle } from "lucide-react";
import { PLATFORMS, PLATFORM_LABELS } from "@cs/shared";
import { Button, Card } from "@/components/ui";

export const Section = ({ id, title, text, children }: { id?: string; title: string; text?: string; children: React.ReactNode }) => (
  <section id={id} className="mx-auto max-w-6xl px-4 pt-20">
    <h2 className="text-3xl font-semibold">{title}</h2>
    {text && <p className="mt-2 max-w-2xl text-muted">{text}</p>}
    <div className="mt-8">{children}</div>
  </section>
);

const steps = [
  ["Register", "An approved manufacturer records each physical unit with its own serial number and barcode."],
  ["Hash", "The server builds a fixed, versioned record of the unit and computes its SHA-256 fingerprint."],
  ["Anchor", "The manufacturer signs a MetaMask transaction that stores the fingerprint on Ethereum Sepolia."],
  ["Verify", "A scan recomputes the fingerprint and compares it with both the database and the blockchain."],
] as const;
export const Steps = () => (
  <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    {steps.map(([title, text], i) => (
      <li key={title}><Card className="h-full"><span className="font-mono text-sm text-link">0{i + 1}</span><h3 className="mt-3 font-semibold">{title}</h3><p className="mt-2 text-sm text-muted">{text}</p></Card></li>
    ))}
  </ol>
);

export const PlatformCards = ({ skip = true }: { skip?: boolean }) => (
  <>
    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {PLATFORMS.map((p) => (
        <Link key={p} href={`/verify?platform=${p}`} className="rounded-xl border border-line bg-card p-5 transition-colors hover:border-primary">
          <Store className="size-5 text-link" aria-hidden /><span className="mt-3 block font-medium">{PLATFORM_LABELS[p]}</span>
        </Link>
      ))}
    </div>
    <p className="mt-4 text-xs text-muted">Your choice is stored with the scan. CryptographyScan has no partnership or integration with these marketplaces.</p>
    {skip && <Button asChild variant="ghost" className="mt-2 -ml-4"><Link href="/verify">Skip and verify now</Link></Button>}
  </>
);

const features = [
  [ScanLine, "Three ways to check", "Live camera, barcode photo, or typing the code."],
  [Fingerprint, "Tamper evidence", "Changing any registered field changes the SHA-256 hash and fails verification."],
  [ShieldAlert, "Copy detection", "Unusual scan patterns raise graded alerts with the reasons shown."],
  [XCircle, "Revocation", "Recalled or compromised units are revoked on chain and flagged at once."],
  [History, "Traceability", "Batches, serial numbers, transactions and scan history stay linked."],
  [Boxes, "Serialized units", "Every item in a batch has its own identity, even with the same SKU."],
] as const;
export const Features = () => (
  <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
    {features.map(([Icon, title, text]) => <div key={title} className="border-t border-line pt-4"><Icon className="size-5 text-link" aria-hidden /><h3 className="mt-3 font-semibold">{title}</h3><p className="mt-1 text-sm text-muted">{text}</p></div>)}
  </div>
);

export const Blockchain = () => (
  <div className="grid gap-4 md:grid-cols-3">
    {([[Link2, "What goes on chain", "A digest of the unit ID, the product hash, the manufacturer wallet, timestamps and revocation status."],
       [ShieldCheck, "What stays off chain", "Names, accounts, product descriptions and scan history stay in the private database."],
       [Wallet, "Who can write", "Only wallets authorized by the contract administrator can register units. Keys never leave MetaMask."]] as const)
      .map(([Icon, t, d]) => <Card key={t}><Icon className="size-5 text-link" aria-hidden /><h3 className="mt-3 font-semibold">{t}</h3><p className="mt-2 text-sm text-muted">{d}</p></Card>)}
  </div>
);

export const Benefits = () => (
  <ul className="grid gap-3 sm:grid-cols-2">
    {["Give every unit a CODE128 label you can print yourself", "Prove a record was registered by your wallet, at a known time", "See where unusual scan activity appears", "Revoke a unit and have customers warned immediately", "Export products, scans and alerts as CSV", "No customer account needed to verify"].map((b) => (
      <li key={b} className="flex gap-3 rounded-lg border border-line bg-card p-4 text-sm"><ShieldCheck className="size-5 shrink-0 text-ok-fg" aria-hidden />{b}</li>
    ))}
  </ul>
);

const faq = [
  ["Does a green result mean my item is genuine?", "It means the registered information matches the blockchain record. A barcode can be copied onto a counterfeit item, so also check packaging, seller and scan warnings."],
  ["Do I need an account or a wallet to verify?", "No. Verification is free and open. An account only adds a personal history."],
  ["Why was I warned about duplicate scans?", "The same code was scanned in a pattern that deserves a second look. It is a prompt to check, not proof of a fake."],
  ["What if the blockchain cannot be reached?", "You see 'Verification unavailable' and can retry. A network problem is never reported as a counterfeit."],
  ["Is this Ethereum mainnet?", "No. The project uses the Sepolia test network, which carries no real money."],
] as const;
export const Faq = () => (
  <div className="max-w-3xl divide-y divide-line border-y border-line">
    {faq.map(([q, a]) => <details key={q} className="group py-4"><summary className="cursor-pointer font-medium">{q}</summary><p className="mt-2 text-sm text-muted">{a}</p></details>)}
  </div>
);
