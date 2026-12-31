import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Providers } from "@/components/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "CryptographyScan | Scan. Verify. Trust.", template: "%s | CryptographyScan" },
  description: "Check product registration and integrity using barcode scanning, SHA-256 cryptography and blockchain technology.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <body className="min-h-screen font-sans antialiased"><Providers>{children}</Providers></body>
    </html>
  );
}
