import path from "node:path";
import { fileURLToPath } from "node:url";

const backend = process.env.BACKEND_URL || "http://localhost:4000";
if (process.env.VERCEL && !process.env.BACKEND_URL) throw new Error("Set BACKEND_URL (your Render URL) in the Vercel project settings.");

/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ["@cs/shared"],
  turbopack: { root: path.join(path.dirname(fileURLToPath(import.meta.url)), "../..") },
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend.replace(/\/$/, "")}/api/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=()" },
    ] }];
  },
};
