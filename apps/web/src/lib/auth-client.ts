import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_API_URL || undefined,
  plugins: [inferAdditionalFields({ user: { role: { type: "string", input: false } } })],
});
export const { useSession, signIn, signUp, signOut } = authClient;
export const homeFor = (role?: string | null) => (role === "ADMIN" ? "/admin" : role === "MANUFACTURER" ? "/dashboard" : "/history");
