import { unauthorized, userFromRequest } from "@/lib/auth";
import { findEngine } from "@/lib/latex";

export async function GET(req: Request) {
  if (!(await userFromRequest(req))) return unauthorized();
  const e = await findEngine();
  return Response.json({ available: !!e, engine: e?.name ?? null });
}
