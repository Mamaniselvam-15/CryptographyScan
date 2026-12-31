/** LOCAL DEVELOPMENT ONLY: creates clearly labelled demo accounts. No products, scans or chain data are faked. */
import { auth } from "../src/services/auth";
import { prisma } from "../src/db/prisma";
import { env } from "../src/config/env";

if (env.NODE_ENV === "production" || !/localhost|127\.0\.0\.1/.test(env.DATABASE_URL) && process.env.ALLOW_DEMO_SEED !== "yes") {
  console.error("Refusing to seed: this looks like a hosted database. Set ALLOW_DEMO_SEED=yes only for a throwaway development database.");
  process.exit(1);
}
const password = process.env.SEED_PASSWORD;
if (!password || password.length < 10) {
  console.error("Set SEED_PASSWORD (10+ characters) in your shell, then run the seed again.");
  process.exit(1);
}
for (const [email, name, role] of [["admin@demo.local", "Demo Admin", "ADMIN"], ["maker@demo.local", "Demo Manufacturer", "CUSTOMER"], ["customer@demo.local", "Demo Customer", "CUSTOMER"]] as const) {
  if (!(await prisma.user.findUnique({ where: { email } }))) await auth.api.signUpEmail({ body: { email, name, password } });
  await prisma.user.update({ where: { email }, data: { role } });
  console.log(`ready: ${email}`);
}
await prisma.$disconnect();
