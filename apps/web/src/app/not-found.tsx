import Link from "next/link";
export default function NotFound() {
  return <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center"><h1 className="text-3xl font-semibold">Page not found</h1><p className="text-muted">That address does not exist.</p><Link href="/" className="text-link underline">Go to the home page</Link></main>;
}
