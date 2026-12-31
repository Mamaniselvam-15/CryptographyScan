import { Footer, Nav } from "@/components/site";
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <><a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3">Skip to content</a><Nav /><main id="main">{children}</main><Footer /></>;
}
