"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Logo } from "./Logo";

const NAV = [
  ["/profile", "Profile"],
  ["/answers", "Answers"],
  ["/documents", "Documents"],
  ["/chat", "Chat"],
] as const;

export function Topbar({ email }: { email: string }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function toggleTheme() {
    const root = document.documentElement;
    const light = root.dataset.theme !== "light";
    if (light) root.dataset.theme = "light";
    else delete root.dataset.theme;
    try {
      localStorage.setItem("prefill:theme", light ? "light" : "dark");
    } catch {}
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="topbar">
      <Link href="/documents"><Logo size={18} /></Link>
      <nav className="nav" aria-label="Main">
        {NAV.map(([href, label]) => (
          <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
      <div className="spacer" />
      <div id="topbar-actions" />
      <div className="menu-wrap" ref={wrap}>
        <button className="avatar" aria-label="Account menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {email[0]}
        </button>
        {open && (
          <div className="menu" role="menu">
            <div className="who">{email}</div>
            <Link href="/settings" onClick={() => setOpen(false)}>AI &amp; extension settings</Link>
            <button onClick={toggleTheme}>Toggle light / dark</button>
            <button onClick={logout}>Sign out</button>
          </div>
        )}
      </div>
    </header>
  );
}
