import { createSession, SESSION_COOKIE, sessionCookieOptions, verifyUser } from "@/lib/auth";
import { cookies } from "next/headers";

export async function POST(req: Request) {
  const { email, password } = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const user = email && password ? await verifyUser(email.trim().toLowerCase(), password) : null;
  if (!user) return Response.json({ error: "Wrong email or password." }, { status: 401 });
  const { token, maxAge } = createSession(user.id, "web");
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(maxAge, req));
  return Response.json({ ok: true });
}
