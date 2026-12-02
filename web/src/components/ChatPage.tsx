"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { chatMulti, loadAiConfig, type AiConfig } from "@/lib/ai";
import { buildSystem, MODES, parseReply, type Mode, type Segment } from "@/lib/chat";
import type { Profile } from "@/lib/profile";

type Msg = { role: "user" | "assistant"; text: string; error?: boolean; attached?: string };
type DocSummary = { id: string; label: string; kind: string; is_tex: boolean; mime: string; filename: string };

const STORE = "prefill:chat";

function toB64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function ChatPage() {
  const [cfg, setCfg] = useState<(AiConfig & { remember: boolean }) | null>(null);
  const [mode, setMode] = useState<Mode>("general");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [docs, setDocs] = useState<DocSummary[]>([]);
  const [baseId, setBaseId] = useState("");
  const [pdf, setPdf] = useState<{ name: string; b64: string } | null>(null);
  const [pdfDocId, setPdfDocId] = useState("");
  const ctx = useRef<{ profile: Profile | null; answers: { question: string; answer: string }[] } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const pdfInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCfg(loadAiConfig());
    api<DocSummary[]>("/api/documents").then(setDocs);
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "null");
      if (saved?.msgs) setMsgs(saved.msgs);
      if (saved?.mode) setMode(saved.mode);
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify({ msgs: msgs.slice(-40), mode }));
    } catch {}
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs, mode]);

  const texDocs = docs.filter((d) => d.is_tex);
  const pdfDocs = docs.filter((d) => d.mime === "application/pdf");
  const current = MODES.find((m) => m.id === mode)!;

  async function send(preset?: string) {
    const request = (preset ?? text).trim();
    if (!request || !cfg || busy) return;
    setBusy(true);
    setText("");
    const history = msgs.filter((m) => !m.error);
    let attached: string | undefined;
    try {
      if (!ctx.current) {
        const [profile, answers] = await Promise.all([
          api<Profile>("/api/profile"),
          api<{ question: string; answer: string }[]>("/api/answers"),
        ]);
        ctx.current = { profile, answers };
      }
      let base: { label: string; content: string } | null = null;
      if ((mode === "tailor_cv" || mode === "tailor_letter") && baseId) {
        const d = await api<{ label: string; content: string | null }>(`/api/documents/${baseId}`);
        if (d.content) base = { label: d.label, content: d.content };
      }
      let pdfB64: string | undefined;
      if (mode === "convert") {
        if (pdf) {
          pdfB64 = pdf.b64;
          attached = pdf.name;
        } else if (pdfDocId) {
          const r = await fetch(`/api/documents/${pdfDocId}/file`);
          if (!r.ok) throw new Error("Could not load that file.");
          pdfB64 = toB64(await r.arrayBuffer());
          attached = pdfDocs.find((d) => d.id === pdfDocId)?.label;
        }
      }
      setMsgs((m) => [...m, { role: "user", text: request, attached }]);
      const system = buildSystem(mode, { ...ctx.current, docs, base });
      const reply = await chatMulti(
        cfg,
        system,
        [...history.slice(-10).map((m) => ({ role: m.role, text: m.text })), { role: "user", text: request, pdfB64 }],
      );
      setMsgs((m) => [...m, { role: "assistant", text: reply }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", text: (e as Error).message, error: true }]);
    } finally {
      setBusy(false);
    }
  }

  function newChat() {
    setMsgs([]);
    setPdf(null);
    setPdfDocId("");
  }

  async function pickPdf(f: File) {
    setPdf({ name: f.name, b64: toB64(await f.arrayBuffer()) });
    setPdfDocId("");
  }

  return (
    <div className="chatpage">
      <div className="chat-top">
        <div className="chips-row" role="tablist" aria-label="Chat mode">
          {MODES.map((m) => (
            <button key={m.id} role="tab" aria-selected={mode === m.id} className={`modechip ${mode === m.id ? "on" : ""}`} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="spacer" />
        {msgs.length > 0 && <button className="btn sm ghost" onClick={newChat}>New chat</button>}
      </div>

      {(mode === "tailor_cv" || mode === "tailor_letter" || mode === "convert") && (
        <div className="ctxbar">
          {mode !== "convert" && (
            <label className="row">
              <span className="label">{mode === "tailor_cv" ? "Base CV" : "Reference CV"}</span>
              <select className="select" style={{ width: 240, height: 30 }} value={baseId} onChange={(e) => setBaseId(e.target.value)}>
                <option value="">{mode === "tailor_cv" ? "Template / profile only" : "Profile only"}</option>
                {texDocs.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
          )}
          {mode === "convert" && (
            <>
              <button className="btn sm" onClick={() => pdfInput.current?.click()}>{pdf ? `📎 ${pdf.name}` : "Attach PDF"}</button>
              <input ref={pdfInput} type="file" accept="application/pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) pickPdf(f); e.target.value = ""; }} />
              {pdfDocs.length > 0 && (
                <select className="select" style={{ width: 220, height: 30 }} value={pdfDocId} onChange={(e) => { setPdfDocId(e.target.value); setPdf(null); }}>
                  <option value="">or pick an uploaded PDF…</option>
                  {pdfDocs.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              )}
              {(pdf || pdfDocId) && <button className="btn sm ghost" onClick={() => { setPdf(null); setPdfDocId(""); }}>Clear</button>}
            </>
          )}
        </div>
      )}

      <div className="chat-log">
        <div className="chat-inner">
          {msgs.length === 0 && (
            <div className="chat-empty">
              <h2>{current.label}</h2>
              <p className="muted" style={{ margin: 0 }}>{current.hint}</p>
              <div className="suggest">
                {current.starters.map((q) => (
                  <button key={q} type="button" onClick={() => { setText(q); document.getElementById("chat-input")?.focus(); }}>
                    {q.trim()}
                  </button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m, i) => <Bubble key={i} m={m} />)}
          {busy && <div className="bubble ai"><span className="tag">assistant</span>Working…</div>}
          <div ref={end} />
        </div>
      </div>

      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea
          id="chat-input"
          className="textarea"
          rows={2}
          value={text}
          disabled={!cfg || busy}
          placeholder={cfg ? "Message — Enter to send, Shift+Enter for a new line" : "Add your API key in settings to use the chat"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        {cfg ? (
          <div className="col">
            <button className="btn primary" disabled={busy || !text.trim()}>Send</button>
            <span className="model">[{cfg.model}]</span>
          </div>
        ) : (
          <Link className="btn primary" href="/settings">Add key</Link>
        )}
      </form>
    </div>
  );
}

function Bubble({ m }: { m: Msg }) {
  if (m.role === "user") {
    return (
      <div className="bubble you">
        <span className="tag">you{m.attached ? ` · 📎 ${m.attached}` : ""}</span>
        {m.text}
      </div>
    );
  }
  if (m.error) {
    return <div className="bubble ai" style={{ color: "var(--error)" }}><span className="tag" style={{ color: "var(--error)" }}>error</span>{m.text}</div>;
  }
  return (
    <div className="bubble ai">
      <span className="tag">assistant</span>
      {parseReply(m.text).map((s, i) => <Seg key={i} s={s} />)}
      <div className="row" style={{ marginTop: 6 }}>
        <Copy text={m.text.replace(/<\/?(document|answer)[^>]*>/g, "")} label="Copy" />
      </div>
    </div>
  );
}

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="btn sm ghost" onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {done ? "Copied" : label}
    </button>
  );
}

function Seg({ s }: { s: Segment }) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "saved" | "err"; id?: string; msg?: string }>({ kind: "idle" });
  const [title, setTitle] = useState(s.type === "document" ? s.title : "");

  if (s.type === "text") return <div style={{ whiteSpace: "pre-wrap" }}>{s.text.trim()}</div>;

  async function saveDoc() {
    if (s.type !== "document") return;
    setState({ kind: "busy" });
    try {
      const r = await api<{ id: string }>("/api/documents", { method: "POST", json: { kind: s.kind, label: title || s.title, content: s.content } });
      try { localStorage.setItem("prefill:lastDoc", r.id); } catch {}
      setState({ kind: "saved", id: r.id });
    } catch (e) {
      setState({ kind: "err", msg: (e as Error).message });
    }
  }
  async function saveAnswer() {
    if (s.type !== "answer") return;
    setState({ kind: "busy" });
    try {
      await api("/api/answers", { method: "POST", json: { question: s.question, answer: s.text } });
      setState({ kind: "saved" });
    } catch (e) {
      setState({ kind: "err", msg: (e as Error).message });
    }
  }

  if (s.type === "answer") {
    return (
      <div className="card">
        <span className="label">Answer · {s.question}</span>
        <div style={{ whiteSpace: "pre-wrap" }}>{s.text}</div>
        <div className="row">
          <button className="btn sm" disabled={state.kind === "busy" || state.kind === "saved"} onClick={saveAnswer}>
            {state.kind === "saved" ? "Added to Answers" : "Add to Answers"}
          </button>
          <Copy text={s.text} label="Copy" />
          {state.kind === "err" && <span className="status err">{state.msg}</span>}
        </div>
      </div>
    );
  }
  return (
    <div className="card">
      <div className="row">
        <span className="label">{s.kind === "cv" ? "CV" : "Cover letter"} · LaTeX</span>
        <div className="spacer" />
        <Copy text={s.content} label="Copy source" />
      </div>
      <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Document label" />
      <pre className="srcpeek">{s.content.split("\n").slice(0, 14).join("\n")}{s.content.split("\n").length > 14 ? "\n…" : ""}</pre>
      <div className="row">
        {state.kind === "saved" ? (
          <>
            <span className="status ok">● saved</span>
            <Link className="btn sm primary" href="/documents">Open in Documents</Link>
          </>
        ) : (
          <button className="btn sm primary" disabled={state.kind === "busy"} onClick={saveDoc}>Save as document</button>
        )}
        {state.kind === "err" && <span className="status err">{state.msg}</span>}
      </div>
    </div>
  );
}
