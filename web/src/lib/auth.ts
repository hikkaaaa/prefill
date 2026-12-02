import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";

export const SESSION_COOKIE = "prefill_session";
const WEB_TTL = 1000 * 60 * 60 * 24 * 30;
const EXT_TTL = 1000 * 60 * 60 * 24 * 365;

export type User = { id: string; email: string };

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export async function createUser(email: string, password: string): Promise<User> {
  const id = crypto.randomUUID();
  const hash = await bcrypt.hash(password, 11);
  db.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)").run(
    id,
    email,
    hash,
    Date.now(),
  );
  return { id, email };
}

export async function verifyUser(email: string, password: string): Promise<User | null> {
  const row = db.prepare("SELECT id, email, password_hash FROM users WHERE email = ?").get(email) as
    | { id: string; email: string; password_hash: string }
    | undefined;
  // Compare against a dummy hash when the user is unknown so timing doesn't leak existence.
  const hash = row?.password_hash ?? "$2a$11$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";
  const ok = await bcrypt.compare(password, hash);
  return ok && row ? { id: row.id, email: row.email } : null;
}

export function createSession(userId: string, kind: "web" | "ext"): { token: string; maxAge: number } {
  const token = crypto.randomBytes(32).toString("base64url");
  const ttl = kind === "web" ? WEB_TTL : EXT_TTL;
  db.prepare("INSERT INTO sessions (id, user_id, kind, expires_at) VALUES (?, ?, ?, ?)").run(
    sha(token),
    userId,
    kind,
    Date.now() + ttl,
  );
  return { token, maxAge: Math.floor(ttl / 1000) };
}

export function destroySession(token: string) {
  db.prepare("DELETE FROM sessions WHERE id = ?").run(sha(token));
}

function userForToken(token: string | undefined | null, kind?: "web" | "ext"): User | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.email, s.kind, s.expires_at FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
    )
    .get(sha(token)) as { id: string; email: string; kind: string; expires_at: number } | undefined;
  if (!row || row.expires_at < Date.now()) return null;
  if (kind && row.kind !== kind) return null;
  return { id: row.id, email: row.email };
}

/** Current user from the web session cookie (server components, route handlers). */
export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  return userForToken(jar.get(SESSION_COOKIE)?.value, "web");
}

/** User for an API request: web cookie, or `Authorization: Bearer` extension token. */
export async function userFromRequest(req: Request): Promise<User | null> {
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) return userForToken(auth.slice(7), "ext");
  return currentUser();
}

export function sessionCookieOptions(maxAge: number, req?: Request) {
  // Secure only when the request actually came in over HTTPS (directly or via a proxy).
  const proto = req?.headers.get("x-forwarded-proto") ?? (req ? new URL(req.url).protocol.replace(":", "") : "");
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: proto === "https",
    path: "/",
    maxAge,
  };
}

export function unauthorized() {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}
