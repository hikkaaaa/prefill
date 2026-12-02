import { unauthorized, userFromRequest } from "@/lib/auth";
import { db } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const { id } = await params;
  const { question = "", answer = "" } = (await req.json().catch(() => ({}))) as { question?: string; answer?: string };
  const r = db
    .prepare("UPDATE answers SET question = ?, answer = ?, updated_at = ? WHERE id = ? AND user_id = ?")
    .run(question, answer, Date.now(), id, user.id);
  return r.changes ? Response.json({ ok: true }) : Response.json({ error: "not found" }, { status: 404 });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const { id } = await params;
  db.prepare("DELETE FROM answers WHERE id = ? AND user_id = ?").run(id, user.id);
  return Response.json({ ok: true });
}
