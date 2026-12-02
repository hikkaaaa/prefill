import { unauthorized, userFromRequest } from "@/lib/auth";
import { db } from "@/lib/db";
import { compileLatex } from "@/lib/latex";
import { getDoc, KINDS, removeFile, summary, writeFile } from "@/lib/documents";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const doc = getDoc((await params).id, user.id);
  if (!doc) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ ...summary(doc), content: doc.content, notes: doc.notes ?? "" });
}

/** Rename / relabel, and (for LaTeX docs) overwrite the source and recompile the stored PDF. */
export async function PUT(req: Request, { params }: Ctx) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const doc = getDoc((await params).id, user.id);
  if (!doc) return Response.json({ error: "not found" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { label?: string; kind?: string; content?: string; notes?: string };

  const label = body.label?.trim() || doc.label;
  const kind = body.kind && KINDS.includes(body.kind as (typeof KINDS)[number]) ? body.kind : doc.kind;
  const content = doc.content !== null && typeof body.content === "string" ? body.content : doc.content;
  db.prepare("UPDATE documents SET label = ?, kind = ?, content = ?, updated_at = ? WHERE id = ?").run(
    label,
    kind,
    content,
    Date.now(),
    doc.id,
  );

  if (typeof body.notes === "string") db.prepare("UPDATE documents SET notes = ? WHERE id = ?").run(body.notes, doc.id);

  let compile: { ok: boolean; error?: string } | undefined;
  if (typeof body.content === "string" && content !== null) {
    const r = await compileLatex(content);
    if (r.ok) {
      await writeFile(doc.id, r.pdf);
      db.prepare("UPDATE documents SET has_file = 1 WHERE id = ?").run(doc.id);
      compile = { ok: true };
    } else {
      compile = { ok: false, error: r.error };
    }
  }
  return Response.json({ ok: true, compile });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const doc = getDoc((await params).id, user.id);
  if (!doc) return Response.json({ ok: true });
  db.prepare("DELETE FROM documents WHERE id = ?").run(doc.id);
  await removeFile(doc.id);
  return Response.json({ ok: true });
}
