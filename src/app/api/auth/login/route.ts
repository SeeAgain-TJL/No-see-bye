import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/core/prisma";
import { signToken, withSession } from "@/core/auth";
import { apiError, checkOrigin, HttpError, jsonBody } from "@/core/http";
import { rateLimit } from "@/core/rate-limit";
import { publicUser } from "@/core/user";
const schema = z.object({ emailOrUsername: z.string().trim().toLowerCase().min(1, "请输入用户名或手机号").max(254), password: z.string().min(1, "请输入密码").max(72) });
export async function POST(req: NextRequest) {
  try {
    checkOrigin(req);
    const body = schema.parse(await jsonBody(req));
    rateLimit(`login:${body.emailOrUsername}`);
    const user = await prisma.user.findFirst({ where: { OR: [{ email: body.emailOrUsername }, { username: body.emailOrUsername }, { phone: body.emailOrUsername }] }, include: { oauthAccounts: { select: { provider: true } } } });
    const hash = user?.passwordHash || "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
    const valid = await bcrypt.compare(body.password, hash);
    if (!user) throw new HttpError(404, "该账号尚未注册，请先创建账号");
    if (!user.hasLocalPassword) {
      if (user.oauthAccounts.some(account => account.provider === "github"))
        throw new HttpError(400, "该账号使用 GitHub 登录，请使用下方入口");
      throw new HttpError(400, "该账号的第三方登录入口已停用，请联系站点管理员");
    }
    if (!valid) throw new HttpError(401, "密码不正确，请重新输入");
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastSeenAt: new Date(), loginCount: { increment: 1 } } });
    return withSession(NextResponse.json({ user: publicUser(user) }), signToken({ userId: user.id, email: user.email, sessionVersion: user.sessionVersion }));
  } catch (error) { return apiError(error); }
}
