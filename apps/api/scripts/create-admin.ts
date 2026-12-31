/** Creates or promotes an administrator. There is deliberately no web route for this. */
import { createInterface } from "node:readline/promises";
import { auth } from "../src/services/auth";
import { prisma } from "../src/db/prisma";

async function ask(question: string) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}
const email = (process.env.ADMIN_EMAIL ?? (await ask("Admin email: "))).toLowerCase();
const existing = await prisma.user.findUnique({ where: { email } });
if (!existing) {
  const name = process.env.ADMIN_NAME ?? (await ask("Admin name: "));
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error("Set ADMIN_PASSWORD securely before creating a new admin.");
  await auth.api.signUpEmail({ body: { name, email, password } });
}
const user = await prisma.user.update({ where: { email }, data: { role: "ADMIN" } });
await prisma.auditLog.create({ data: { action: "ADMIN_GRANTED_BY_CLI", entityType: "User", entityId: user.id } });
console.log(`${email} is now an administrator.${existing ? " Their existing password is unchanged." : ""}`);
await prisma.$disconnect();
