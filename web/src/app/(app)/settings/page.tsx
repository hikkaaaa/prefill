import { redirect } from "next/navigation";
import { SettingsPanel } from "@/components/SettingsPanel";
import { currentUser } from "@/lib/auth";

export default async function Page() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return <SettingsPanel email={user.email} />;
}
