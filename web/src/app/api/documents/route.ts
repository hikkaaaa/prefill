import { unauthorized, userFromRequest } from "@/lib/auth";
import { compileLatex } from "@/lib/latex";
import { db } from "@/lib/db";
import { KINDS, summary, writeFile, type DocRow } from "@/lib/documents";
import { COVER_LETTER_TEMPLATE, JAKE_TEMPLATE } from "@/lib/template";
import crypto from "node:crypto";

export async function GET(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const rows = db.prepare("SELECT * FROM documents WHERE user_id = ? ORDER BY label COLLATE NOCASE").all(user.id) as DocRow[];
  return Response.json(rows.map(summary));
}

export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const id = crypto.randomUUID();
  const now = Date.now();
  const ct = req.headers.get("content-type") ?? "";

  let label: string, kind: string, filename: string, mime: string;
  let content: string | null = null;
  let bytes: Buffer | null = null;

  if (ct.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "file required" }, { status: 400 });
    if (file.size > 20 * 1024 * 1024) return Response.json({ error: "File is larger than 20 MB." }, { status: 413 });
    label = String(form.get("label") || file.name.replace(/\.[^.]+$/, ""));
    kind = String(form.get("kind") || "other");
    filename = file.name;
    const buf = Buffer.from(await file.arrayBuffer());
    if (/\.tex$/i.test(file.name)) {
      content = buf.toString("utf8");
      mime = "application/x-tex";
    } else {
      bytes = buf;
      mime = file.type || "application/octet-stream";
    }
  } else {
    const body = (await req.json().catch(() => ({}))) as { label?: string; kind?: string; template?: string; content?: string };
    kind = body.kind ?? "cv";
    label = body.label || (kind === "cover_letter" ? "Cover Letter" : "CV");
    content =
      typeof body.content === "string"
        ? body.content
        : kind === "cover_letter" || body.template === "cover_letter"
          ? COVER_LETTER_TEMPLATE
          : JAKE_TEMPLATE;
    filename = "main.tex";
    mime = "application/x-tex";
  }
  if (!KINDS.includes(kind as (typeof KINDS)[number])) kind = "other";

  let hasFile = 0;
  if (bytes) {
    await writeFile(id, bytes);
    hasFile = 1;
  }
  db.prepare(
    `INSERT INTO documents (id, user_id, label, kind, filename, mime, content, has_file, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, user.id, label, kind, filename, mime, content, hasFile, now);

  if (content !== null) {
    const r = await compileLatex(content);
    if (r.ok) {
      await writeFile(id, r.pdf);
      db.prepare("UPDATE documents SET has_file = 1 WHERE id = ?").run(id);
    }
  }
  return Response.json({ id });
}
