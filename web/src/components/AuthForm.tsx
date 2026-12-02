"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { Logo } from "./Logo";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/${mode}`, { method: "POST", json: { email, password } });
      router.replace("/documents");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-card">
        <Logo size={28} />
        <p className="muted" style={{ margin: 0 }}>
          A private workspace for your CVs, cover letters and answers.
        </p>
        <form onSubmit={submit}>
          <label className="field">
            <span className="label">Email</span>
            <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Password</span>
            <input
              className="input"
              type="password"
              required
              minLength={mode === "signup" ? 8 : undefined}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <div className="notice error" role="alert">{error}</div>}
          <button className="btn primary" disabled={busy}>
            {mode === "signup" ? "Create account" : "Sign in"}
          </button>
        </form>
        <div className="muted">
          {mode === "signup" ? (
            <>Already have an account? <Link href="/login" style={{ color: "var(--text)" }}>Sign in</Link></>
          ) : (
            <>New here? <Link href="/signup" style={{ color: "var(--text)" }}>Create an account</Link></>
          )}
        </div>
      </div>
    </div>
  );
}
