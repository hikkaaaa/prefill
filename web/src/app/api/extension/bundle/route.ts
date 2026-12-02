import { unauthorized, userFromRequest } from "@/lib/auth";
import { db } from "@/lib/db";
import { summary, type DocRow } from "@/lib/documents";
import { emptyProfile, type Profile } from "@/lib/profile";

/** Everything the extension needs in one call. The AI key is NOT here — it never touches the server. */
export async function GET(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const p = db.prepare("SELECT data FROM profiles WHERE user_id = ?").get(user.id) as { data: string } | undefined;
  const answers = db.prepare("SELECT id, question, answer FROM answers WHERE user_id = ?").all(user.id);
  const docs = db.prepare("SELECT * FROM documents WHERE user_id = ?").all(user.id) as DocRow[];
  return Response.json({
    email: user.email,
    profile: p ? (JSON.parse(p.data) as Profile) : emptyProfile(),
    answers,
    documents: docs.map(summary),
  });
}
