import { redirect } from "next/navigation";
import { Topbar } from "@/components/Topbar";
import { currentUser } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <div className="shell">
      <Topbar email={user.email} />
      <main className="main">{children}</main>
    </div>
  );
}
