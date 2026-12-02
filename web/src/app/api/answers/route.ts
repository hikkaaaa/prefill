import { unauthorized, userFromRequest } from "@/lib/auth";
import { db } from "@/lib/db";
import crypto from "node:crypto";

export async function GET(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const rows = db
    .prepare("SELECT id, question, answer, updated_at FROM answers WHERE user_id = ? ORDER BY updated_at DESC")
    .all(user.id);
  return Response.json(rows);
}

export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const { question = "", answer = "" } = (await req.json().catch(() => ({}))) as { question?: string; answer?: string };
  const id = crypto.randomUUID();
  db.prepare("INSERT INTO answers (id, user_id, question, answer, updated_at) VALUES (?, ?, ?, ?, ?)").run(
    id,
    user.id,
    question,
    answer,
    Date.now(),
  );
  return Response.json({ id, question, answer, updated_at: Date.now() });
}
