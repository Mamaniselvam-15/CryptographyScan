import { hashPassword, verifyPassword } from "better-auth/crypto";
import { prisma } from "../src/db/prisma";
const email = process.env.RESET_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.RESET_ADMIN_PASSWORD;
if (!email || process.env.RESET_CONFIRM !== email) throw new Error("Explicit email confirmation required.");
if (!password || password.length < 10 || password.length > 128) throw new Error("Password must be 10 to 128 characters.");
const hash = await hashPassword(password);
if (!(await verifyPassword({ hash, password }))) throw new Error("Password hash verification failed.");
try {
    await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({ where: { email } });
        if (!user || user.role !== "ADMIN" || user.disabled) throw new Error("Enabled administrator not found.");
        const result = await tx.account.updateMany({ where: { userId: user.id, providerId: "credential" }, data: { password: hash } });
        if (result.count !== 1) throw new Error("Expected exactly one credential account.");
        await tx.session.deleteMany({ where: { userId: user.id } });
        await tx.auditLog.create({ data: { action: "ADMIN_PASSWORD_RESET_BY_CLI", entityType: "User", entityId: user.id } });

    });
    console.log(`Password reset for ${email}. Existing sessions were revoked.`);

} finally {
    await prisma.$disconnect();
}
