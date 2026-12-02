import { unauthorized, userFromRequest } from "@/lib/auth";
import { db, filePath } from "@/lib/db";
import { compileLatex } from "@/lib/latex";
import { getDoc, slug, writeFile } from "@/lib/documents";
import fs from "node:fs/promises";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET  → the PDF (compiled from LaTeX) or the uploaded file. `?download=1` forces a download,
 *        `?source=1` returns the .tex source.
 * POST → replace the file with a new upload (multipart `file`).
 */
export async function GET(req: Request, { params }: Ctx) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const doc = getDoc((await params).id, user.id);
  if (!doc) return Response.json({ error: "not found" }, { status: 404 });
  const url = new URL(req.url);
  const download = url.searchParams.get("download") === "1";
  const disp = (name: string) => `${download ? "attachment" : "inline"}; filename="${name}"`;

  if (doc.content !== null && url.searchParams.get("source") === "1") {
    return new Response(doc.content, {
      headers: { "content-type": "application/x-tex; charset=utf-8", "content-disposition": disp(`${slug(doc.label)}.tex`) },
    });
  }

  let data: Buffer | null = null;
  try {
    data = await fs.readFile(filePath(doc.id));
  } catch {}
  if (!data && doc.content !== null) {
    const r = await compileLatex(doc.content);
    if (!r.ok) return Response.json({ error: r.error }, { status: 422 });
    await writeFile(doc.id, r.pdf);
    db.prepare("UPDATE documents SET has_file = 1 WHERE id = ?").run(doc.id);
    data = r.pdf;
  }
  if (!data) return Response.json({ error: "no file" }, { status: 404 });

  const isPdfFromTex = doc.content !== null;
  const mime = isPdfFromTex ? "application/pdf" : doc.mime;
  const name = isPdfFromTex ? `${slug(doc.label)}.pdf` : doc.filename;
  return new Response(new Uint8Array(data), {
    headers: { "content-type": mime, "content-disposition": disp(name), "cache-control": "private, no-store" },
  });
}

export async function POST(req: Request, { params }: Ctx) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const doc = getDoc((await params).id, user.id);
  if (!doc) return Response.json({ error: "not found" }, { status: 404 });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "file required" }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return Response.json({ error: "File is larger than 20 MB." }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());

  if (/\.tex$/i.test(file.name)) {
    db.prepare("UPDATE documents SET content = ?, filename = ?, mime = ?, updated_at = ? WHERE id = ?").run(
      buf.toString("utf8"),
      file.name,
      "application/x-tex",
      Date.now(),
      doc.id,
    );
    await fs.rm(filePath(doc.id), { force: true });
    db.prepare("UPDATE documents SET has_file = 0 WHERE id = ?").run(doc.id);
  } else {
    await writeFile(doc.id, buf);
    db.prepare(
      "UPDATE documents SET content = NULL, filename = ?, mime = ?, has_file = 1, updated_at = ? WHERE id = ?",
    ).run(file.name, file.type || "application/octet-stream", Date.now(), doc.id);
  }
  return Response.json({ ok: true });
}
