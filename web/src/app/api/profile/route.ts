import { unauthorized, userFromRequest } from "@/lib/auth";
import { db } from "@/lib/db";
import { emptyProfile, type Profile } from "@/lib/profile";

export async function GET(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const row = db.prepare("SELECT data FROM profiles WHERE user_id = ?").get(user.id) as { data: string } | undefined;
  return Response.json(row ? (JSON.parse(row.data) as Profile) : emptyProfile());
}

export async function PUT(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const body = (await req.json().catch(() => null)) as Profile | null;
  if (!body || typeof body !== "object") return Response.json({ error: "bad body" }, { status: 400 });
  db.prepare(
    "INSERT INTO profiles (user_id, data) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data",
  ).run(user.id, JSON.stringify(body));
  return Response.json({ ok: true });
}
