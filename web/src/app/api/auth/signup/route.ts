import { createSession, createUser, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { cookies } from "next/headers";

export async function POST(req: Request) {
  const { email, password } = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const e = email?.trim().toLowerCase();
  if (!e || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return Response.json({ error: "Enter a valid email." }, { status: 400 });
  if (!password || password.length < 8) return Response.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  let user;
  try {
    user = await createUser(e, password);
  } catch {
    return Response.json({ error: "An account with that email already exists." }, { status: 409 });
  }
  const { token, maxAge } = createSession(user.id, "web");
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(maxAge, req));
  return Response.json({ ok: true });
}
