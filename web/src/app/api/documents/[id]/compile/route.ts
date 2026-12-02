import { unauthorized, userFromRequest } from "@/lib/auth";
import { compileLatex } from "@/lib/latex";
import { getDoc } from "@/lib/documents";

type Ctx = { params: Promise<{ id: string }> };

/** Compile LaTeX from the request body for live preview, without saving anything. */
export async function POST(req: Request, { params }: Ctx) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const doc = getDoc((await params).id, user.id);
  if (!doc) return Response.json({ error: "not found" }, { status: 404 });
  const { content } = (await req.json().catch(() => ({}))) as { content?: string };
  if (typeof content !== "string") return Response.json({ error: "content required" }, { status: 400 });
  const r = await compileLatex(content);
  if (!r.ok) return Response.json({ error: r.error, unavailable: r.unavailable ?? false }, { status: r.unavailable ? 503 : 422 });
  return new Response(new Uint8Array(r.pdf), {
    headers: { "content-type": "application/pdf", "x-compile-ms": String(r.ms), "cache-control": "no-store" },
  });
}
