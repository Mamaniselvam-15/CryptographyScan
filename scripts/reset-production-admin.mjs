import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const config = parseEnv(readFileSync(new URL("../apps/api/.env.production-admin", import.meta.url), "utf8"));
const email = config.ADMIN_EMAIL?.trim().toLowerCase();
const host = config.NEON_HOST;
const api = fileURLToPath(new URL("../apps/api/", import.meta.url));

async function ask(label, hidden = false, mask = false) {
  if (hidden) process.stdout.write(label);
  const output = hidden ? new Writable({ write(_data, _encoding, done) { done(); } }) : process.stdout;
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  const feedback = () => {
    const count = Math.min(128, rl.line.length);
    process.stdout.write("\r\x1b[2K" + label + "*".repeat(count));
  };
  if (mask) process.stdin.on("keypress", feedback);
  try {
    return await rl.question(hidden ? "" : label);
  } finally {
    if (mask) process.stdin.off("keypress", feedback);
    rl.close();
    if (hidden) process.stdout.write("\n");
  }
}

async function main() {
  if (!process.stdin.isTTY) return "Use an interactive terminal.";
  if (!email || !/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(host ?? "")) {
    return "Check ADMIN_EMAIL and NEON_HOST in apps/api/.env.production-admin.";
  }
  console.log("Production admin password reset for " + email + ". All sessions for this account will end.");
  let confirm;
  do {
    confirm = (await ask("Type the admin email to confirm (" + email + "): ")).trim().toLowerCase();
    if (confirm !== email) console.log("Email mismatch. Retry or press Ctrl+C to cancel.");
  } while (confirm !== email);
  const db = URL.parse((await ask("Paste the Neon production connection string (hidden), then press Enter: ", true)).trim());
  if (!db || !["postgres:", "postgresql:"].includes(db.protocol) ||
      ![host, host.replace(".", "-pooler.")].includes(db.hostname) ||
      db.pathname !== "/CryptographyScan" || db.username !== "CryptographyScan_owner" ||
      !db.password || db.password === "PASSWORD" || (db.port && db.port !== "5432")) {
    return "Expected the CryptographyScan production URL. No changes made.";
  }
  db.search = "?sslmode=verify-full&channel_binding=require";
  db.hash = "";
  let password;
  while (true) {
    password = await ask("New password (10-128 characters): ", true, true);
    if (password.length < 10 || password.length > 128) {
      console.log("Use 10 to 128 characters. Try again.");
      continue;
    }
    if (password === await ask("Repeat new password: ", true, true)) break;
    console.log("Passwords differ. Enter both passwords again.");
  }
  const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/reset-admin-password.ts"], {
    cwd: api, encoding: "utf8", timeout: 60000,
    env: { ...process.env, DATABASE_URL: db.href, DIRECT_URL: db.href, NEON_POOL_FROM_DIRECT: "false",
      RESET_ADMIN_EMAIL: email, RESET_CONFIRM: confirm, RESET_ADMIN_PASSWORD: password },
  });
  if (result.status === 0 && result.stdout.includes("Password reset for " + email)) {
    console.log("Production password reset successful. Sign in at https://cryptographyscan-dev.vercel.app/login");
    return;
  }
  const reason = result.stderr?.match(/Enabled administrator not found|Expected exactly one credential account|ENOTFOUND|ETIMEDOUT|password authentication failed|ECONNREFUSED|ERR_MODULE_NOT_FOUND/i);
  return "Reset not confirmed. " + (reason?.[0] ?? "Check the database connection and admin account.");
}

const message = await main().catch(() => "Reset not confirmed. Check your terminal and connection.");
if (message) {
  console.error(message);
  process.exitCode = 1;
}
