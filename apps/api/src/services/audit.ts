import { prisma, type Prisma } from "../db/prisma";

export const audit = (actorId: string | null, action: string, entityType: string, entityId?: string, metadata?: Prisma.InputJsonValue) =>
  prisma.auditLog.create({ data: { actorId, action, entityType, entityId, metadata } });

export const notify = (userId: string, title: string, body: string, link?: string) =>
  prisma.notification.create({ data: { userId, title, body, link } });

export async function notifyAdmins(title: string, body: string, link?: string) {
  const admins = await prisma.user.findMany({ where: { role: "ADMIN", disabled: false }, select: { id: true } });
  if (admins.length) await prisma.notification.createMany({ data: admins.map((a) => ({ userId: a.id, title, body, link })) });
}
