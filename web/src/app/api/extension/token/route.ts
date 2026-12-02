import { createSession, unauthorized } from "@/lib/auth";
import { currentUser } from "@/lib/auth";

/** Issue a long-lived extension token. Only callable from a signed-in web session. */
export async function POST() {
  const user = await currentUser();
  if (!user) return unauthorized();
  const { token } = createSession(user.id, "ext");
  return Response.json({ token, email: user.email });
}
