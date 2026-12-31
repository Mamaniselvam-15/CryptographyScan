/** Creates or promotes an administrator. There is deliberately no web route for this. */
import { createInterface } from "node:readline/promises";
import { auth } from "../src/services/auth";
import { prisma } from "../src/db/prisma";

async function ask(question: string, hidden = false) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const muted = rl as unknown as { _writeToOutput: (s: string) => void };
  const answer = rl.question(question);
  if (hidden) muted._writeToOutput = () => {};
  const value = (await answer).trim();
  rl.close();
  if (hidden) process.stdout.write("\n");
  return value;
}

const email = (process.env.ADMIN_EMAIL ?? (await ask("Admin email: "))).toLowerCase();
const existing = await prisma.user.findUnique({ where: { email } });
if (!existing) {
  const name = process.env.ADMIN_NAME ?? (await ask("Admin name: "));
  const password = process.env.ADMIN_PASSWORD ?? (await ask("Password (10+ characters, hidden): ", true));
  await auth.api.signUpEmail({ body: { name, email, password } });
}
const user = await prisma.user.update({ where: { email }, data: { role: "ADMIN" } });
await prisma.auditLog.create({ data: { action: "ADMIN_GRANTED_BY_CLI", entityType: "User", entityId: user.id } });
console.log(`${email} is now an administrator.${existing ? " Their existing password is unchanged." : ""}`);
await prisma.$disconnect();
