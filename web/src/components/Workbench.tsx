"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { askAboutFile, askAssistant } from "@/lib/assistant";
import { loadAiConfig } from "@/lib/ai";
import type { Profile } from "@/lib/profile";
import { LatexEditor } from "./LatexEditor";
import { TopbarPortal } from "./TopbarPortal";
import Link from "next/link";

type Doc = {
  id: string;
  label: string;
  kind: "cv" | "cover_letter" | "other";
  filename: string;
  mime: string;
  is_tex: boolean;
  has_file: boolean;
  updated_at: number;
};
type Full = Doc & { content: string | null; notes: string };

const GROUPS: [Doc["kind"], string][] = [
  ["cv", "CVs"],
  ["cover_letter", "Cover letters"],
  ["other", "Other files"],
];

function ago(ts: number | null, now: number) {
  if (!ts) return "";
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

export function Workbench() {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [doc, setDoc] = useState<Full | null>(null);
  const [buffer, setBuffer] = useState("");
  const [saved, setSaved] = useState("");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [cursorLine, setCursorLine] = useState(1);
  const [creating, setCreating] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [engine, setEngine] = useState<boolean | null>(null);

  // preview
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [compile, setCompile] = useState<{ state: "idle" | "busy" | "ok" | "err"; ms?: number; error?: string }>({ state: "idle" });
  const compileSeq = useRef(0);

  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const list = await api<Doc[]>("/api/documents");
    setDocs(list);
    return list;
  }, []);

  useEffect(() => {
    refresh().then((l) => {
      const last = (() => {
        try { return localStorage.getItem("prefill:lastDoc"); } catch { return null; }
      })();
      const pick = l.find((d) => d.id === last) ?? l.find((d) => d.kind === "cv") ?? l[0];
      if (pick) setActiveId(pick.id);
    });
    api<{ available: boolean }>("/api/compiler").then((c) => setEngine(c.available));
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [refresh]);

  const setPdf = useCallback((blob: Blob | null) => {
    setPdfBlob(blob);
    setPdfUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return blob ? URL.createObjectURL(blob) : null;
    });
  }, []);

  // load the active document
  useEffect(() => {
    if (!activeId) {
      setDoc(null);
      return;
    }
    try { localStorage.setItem("prefill:lastDoc", activeId); } catch {}
    let cancelled = false;
    setDrawer(false);
    setPdf(null);
    setCompile({ state: "idle" });
    api<Full>(`/api/documents/${activeId}`).then(async (d) => {
      if (cancelled) return;
      setDoc(d);
      setBuffer(d.content ?? "");
      setSaved(d.content ?? "");
      setSavedAt(d.updated_at);
      setCursorLine(1);
      if (!d.is_tex && d.has_file && d.mime === "application/pdf") {
        const r = await fetch(`/api/documents/${d.id}/file`);
        if (r.ok && !cancelled) setPdf(await r.blob());
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeId, setPdf]);

  // live compile, debounced
  const runCompile = useCallback(
    async (source: string, id: string) => {
      const seq = ++compileSeq.current;
      setCompile((c) => ({ ...c, state: "busy" }));
      const res = await fetch(`/api/documents/${id}/compile`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: source }),
      });
      if (seq !== compileSeq.current) return;
      if (res.ok) {
        setPdf(await res.blob());
        setCompile({ state: "ok", ms: Number(res.headers.get("x-compile-ms")) });
      } else {
        const e = await res.json().catch(() => ({}));
        setCompile({ state: "err", error: (e as { error?: string }).error ?? "Compile failed" });
      }
    },
    [setPdf],
  );

  useEffect(() => {
    if (!doc?.is_tex || engine === false) return;
    const t = setTimeout(() => runCompile(buffer, doc.id), pdfUrl ? 1200 : 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buffer, doc?.id, doc?.is_tex, engine]);

  const dirty = !!doc?.is_tex && buffer !== saved;

  const save = useCallback(async () => {
    if (!doc?.is_tex) return;
    await api(`/api/documents/${doc.id}`, { method: "PUT", json: { content: buffer } });
    setSaved(buffer);
    setSavedAt(Date.now());
    setNow(Date.now());
  }, [doc, buffer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function select(id: string) {
    if (dirty && !confirm("Discard unsaved changes to this document?")) return;
    setActiveId(id);
  }

  function downloadPdf() {
    if (!doc) return;
    if (doc.is_tex && pdfBlob) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(pdfBlob);
      a.download = `${doc.label.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "document"}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } else {
      window.location.href = `/api/documents/${doc.id}/file?download=1`;
    }
  }

  async function rename() {
    if (!doc) return;
    const label = prompt("Document label", doc.label)?.trim();
    if (!label || label === doc.label) return;
    await api(`/api/documents/${doc.id}`, { method: "PUT", json: { label } });
    setDoc({ ...doc, label });
    refresh();
  }

  async function remove() {
    if (!doc || !confirm(`Delete “${doc.label}”? This cannot be undone.`)) return;
    await api(`/api/documents/${doc.id}`, { method: "DELETE" });
    const list = await refresh();
    setActiveId(list[0]?.id ?? null);
  }

  async function replaceFile(file: File) {
    if (!doc) return;
    if (!confirm(`Replace “${doc.label}” with ${file.name}?`)) return;
    const form = new FormData();
    form.append("file", file);
    await api(`/api/documents/${doc.id}/file`, { method: "POST", body: form });
    await refresh();
    setActiveId(null);
    setTimeout(() => setActiveId(doc.id), 0);
  }

  return (
    <div className={`bench ${drawer ? "drawer" : ""}`}>
      <aside className="sidebar" aria-label="Documents">
        <div className="scroll">
          {docs === null && <div className="muted" style={{ padding: 12 }}>Loading…</div>}
          {GROUPS.map(([kind, title]) => {
            const items = (docs ?? []).filter((d) => d.kind === kind);
            if (!items.length) return null;
            return (
              <div key={kind}>
                <div className="side-group label">{title}</div>
                {items.map((d) => (
                  <button key={d.id} className={`side-item ${d.id === activeId ? "active" : ""}`} onClick={() => select(d.id)}>
                    <span className="name">{d.label}</span>
                    {d.id === activeId && <span className="dot" />}
                  </button>
                ))}
              </div>
            );
          })}
          {docs?.length === 0 && <div className="muted" style={{ padding: 12 }}>No documents yet.</div>}
        </div>
        <div className="side-foot">
          <button className="btn" onClick={() => setCreating(true)}>+ New document</button>
        </div>
      </aside>

      {doc ? (
        <>
          <TopbarPortal>
            {doc.is_tex && (
              <span className="status busy">{dirty ? "Unsaved changes" : `Saved · ${ago(savedAt, now)}`}</span>
            )}
            <button className="btn primary sm" style={{ height: 32 }} onClick={downloadPdf} disabled={!pdfBlob && !doc.has_file}>
              Download PDF
            </button>
          </TopbarPortal>

          <div className="work" data-tab={tab} data-single={doc.is_tex ? undefined : ""}>
            <div className="editor-col">
              <div className="filebar">
                <button className="btn sm ghost only-mobile" onClick={() => setDrawer((d) => !d)} aria-label="Toggle document list">☰</button>
                <span className="fname">{doc.is_tex ? "main.tex" : doc.filename}</span>
                <span>{doc.label}</span>
                <div className="spacer" />
                {doc.is_tex && (
                  <span className={`status ${compile.state === "ok" ? "ok" : compile.state === "err" ? "err" : "busy"}`}>
                    {engine === false ? "no compiler" : compile.state === "busy" ? "compiling…" : compile.state === "ok" ? `● compiled ${((compile.ms ?? 0) / 1000).toFixed(1)}s` : compile.state === "err" ? "● error" : ""}
                  </span>
                )}
                <span className="mobile-tabs">
                  <button className={`btn sm ${tab === "edit" ? "" : "ghost"}`} onClick={() => setTab("edit")}>Edit</button>
                  <button className={`btn sm ${tab === "preview" ? "" : "ghost"}`} onClick={() => setTab("preview")}>Preview</button>
                </span>
                {doc.is_tex && <button className="btn sm" onClick={save} disabled={!dirty}>Save</button>}
                <FileMenu
                  isTex={doc.is_tex}
                  texHref={`/api/documents/${doc.id}/file?source=1&download=1`}
                  onRename={rename}
                  onReplace={() => fileInput.current?.click()}
                  onDelete={remove}
                />
                <input ref={fileInput} type="file" hidden accept=".tex,.pdf,.doc,.docx,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) replaceFile(f); e.target.value = ""; }} />
              </div>
              {doc.is_tex ? (
                <LatexEditor value={buffer} onChange={setBuffer} cursorLine={cursorLine} onCursorLine={setCursorLine} />
              ) : (
                <DocPanel key={doc.id} doc={doc} />
              )}
            </div>

            <div className="preview-col">
              <div className="preview-bar">
                <span className="label">Preview</span>
                <div className="spacer" />
                {compile.state === "err" && <span className="status err">compile failed — showing last good PDF</span>}
              </div>
              {compile.state === "err" && <div className="errbox" role="alert">{compile.error}</div>}
              <div className="preview-body">
                {pdfUrl ? (
                  <iframe title="PDF preview" src={`${pdfUrl}#toolbar=0&navpanes=0`} />
                ) : (
                  <div className="empty">
                    {engine === false ? (
                      <span>
                        No LaTeX compiler on the server. Install one (<code>brew install tectonic</code>) and restart to get a live preview.
                      </span>
                    ) : doc.is_tex ? (
                      <span>Compiling…</span>
                    ) : (
                      <span>No preview for this file type. Download it to view.</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {doc.is_tex && <Assistant
            doc={doc}
            docs={docs ?? []}
            buffer={buffer}
            cursorLine={cursorLine}
            onApply={(next) => setBuffer(next)}
            editable={doc.is_tex}
          />}
        </>
      ) : (
        <div className="empty" style={{ gridRow: "1 / 3" }}>
          <div style={{ display: "grid", gap: 12, justifyItems: "center" }}>
            <span>{docs && docs.length ? "Select a document." : "Create your first CV from the Jake’s Resume template, or upload a file."}</span>
            <button className="btn primary" onClick={() => setCreating(true)}>+ New document</button>
            <button className="btn sm ghost only-mobile" onClick={() => setDrawer((d) => !d)}>Documents</button>
          </div>
        </div>
      )}

      {creating && (
        <NewDocument
          onClose={() => setCreating(false)}
          onCreated={async (id) => {
            setCreating(false);
            await refresh();
            setActiveId(id);
          }}
        />
      )}
    </div>
  );
}

function Assistant({
  doc,
  docs,
  buffer,
  cursorLine,
  onApply,
  editable,
}: {
  doc: Full;
  docs: Doc[];
  buffer: string;
  cursorLine: number;
  onApply: (s: string) => void;
  editable: boolean;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<{ text: string; undo?: string; error?: boolean } | null>(null);
  const [cfg, setCfg] = useState<ReturnType<typeof loadAiConfig>>(null);
  const profile = useRef<Profile | null>(null);

  useEffect(() => {
    setCfg(loadAiConfig());
  }, [doc.id]);
  useEffect(() => {
    setReply(null);
  }, [doc.id]);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    const request = text.trim();
    if (!request || !cfg) return;
    setBusy(true);
    setReply(null);
    try {
      profile.current ??= await api<Profile>("/api/profile");
      const r = await askAssistant(cfg, {
        request,
        document: buffer,
        filename: doc.filename,
        cursorLine,
        profile: profile.current,
        otherDocs: docs.filter((d) => d.id !== doc.id).map((d) => d.label),
      });
      if (r.document !== null && editable) {
        const before = buffer;
        onApply(r.document);
        setReply({ text: r.text, undo: before });
      } else {
        setReply({ text: r.text });
      }
      setText("");
    } catch (err) {
      setReply({ text: (err as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="assistant">
      <form className="bar" onSubmit={run}>
        <b>Assistant</b>
        <span className="scope">only reads this document</span>
        <input
          className="prompt"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy || !cfg}
          placeholder={cfg ? `e.g. make line ${cursorLine} lead with the result` : "Add your API key in settings to use the assistant"}
          aria-label="Ask the assistant"
        />
        {cfg ? <span className="model">[{busy ? "working…" : cfg.model}]</span> : <Link className="btn sm" href="/settings">Add key</Link>}
      </form>
      {reply && (
        <div className="reply" role="status">
          <span className="tag" style={reply.error ? { color: "var(--error)" } : undefined}>{reply.error ? "error" : reply.undo !== undefined ? "edited" : "answer"}</span>
          {reply.text}
          {reply.undo !== undefined && (
            <>
              {" "}
              <button className="btn sm ghost" onClick={() => { onApply(reply.undo!); setReply(null); }}>Undo</button>
              <span className="muted"> — preview updates on the right; Save overwrites, Download PDF exports.</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function NewDocument({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<Doc["kind"]>("cv");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      let r: { id: string };
      if (file) {
        const form = new FormData();
        form.append("file", file);
        form.append("kind", kind);
        if (label) form.append("label", label);
        r = await api<{ id: string }>("/api/documents", { method: "POST", body: form });
      } else {
        r = await api<{ id: string }>("/api/documents", { method: "POST", json: { kind, label: label || undefined } });
      }
      onCreated(r.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", display: "grid", placeItems: "center", zIndex: 50, padding: 16 }} onMouseDown={onClose}>
      <form className="panel section" style={{ width: "100%", maxWidth: 420 }} onSubmit={create} onMouseDown={(e) => e.stopPropagation()}>
        <h2>New document</h2>
        <label className="field">
          <span className="label">Label</span>
          <input className="input" autoFocus placeholder="e.g. CV – English Teacher" value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">Type</span>
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value as Doc["kind"])}>
            <option value="cv">CV</option>
            <option value="cover_letter">Cover letter</option>
            <option value="other">Other file</option>
          </select>
        </label>
        <label className="field">
          <span className="label">Start from</span>
          <input className="input" type="file" accept=".tex,.pdf,.doc,.docx,.txt" onChange={(e) => setFile(e.target.files?.[0] ?? null)} style={{ paddingTop: 6 }} />
        </label>
        <div className="notice" style={{ fontSize: 12, color: "var(--muted)" }}>
          The AI assistant can only edit <b style={{ color: "var(--text)" }}>.tex</b> files.
        </div>
        {error && <div className="notice error">{error}</div>}
        <div className="row">
          <button className="btn primary" disabled={busy || (kind === "other" && !file)}>Create</button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

const SUGGESTIONS = [
  "Which applications is this document best for?",
  "What details are missing from my profile?",
  "Draft notes on when to use this file",
  "Summarise my profile in two sentences",
];

/** Side panel for uploaded (non-LaTeX) files: a scoped chat plus notes saved with the document. */
function DocPanel({ doc }: { doc: Full }) {
  const [notes, setNotes] = useState(doc.notes ?? "");
  const [savedNotes, setSavedNotes] = useState(doc.notes ?? "");
  const [msgs, setMsgs] = useState<{ role: "you" | "ai"; text: string; error?: boolean }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const cfg = useRef(loadAiConfig());
  const profile = useRef<Profile | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs]);

  async function saveNotes() {
    if (notes === savedNotes) return;
    await api(`/api/documents/${doc.id}`, { method: "PUT", json: { notes } });
    setSavedNotes(notes);
  }

  async function send(e: React.FormEvent | null, preset?: string) {
    e?.preventDefault();
    const request = (preset ?? text).trim();
    if (!request || !cfg.current || busy) return;
    const history = msgs.filter((m) => !m.error);
    setMsgs((m) => [...m, { role: "you", text: request }]);
    setText("");
    setBusy(true);
    try {
      profile.current ??= await api<Profile>("/api/profile");
      const reply = await askAboutFile(cfg.current, { request, label: doc.label, filename: doc.filename, notes, profile: profile.current, history });
      setMsgs((m) => [...m, { role: "ai", text: reply }]);
    } catch (err) {
      setMsgs((m) => [...m, { role: "ai", text: (err as Error).message, error: true }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="docpanel">
      <div className="chatlog">
        {msgs.length === 0 && (
          <>
            <p className="muted" style={{ margin: 0 }}>
              The AI assistant can see this file’s name, your notes and your profile, not its contents.
            </p>
            <div className="suggest">
              {SUGGESTIONS.map((q) => (
                <button key={q} type="button" disabled={!cfg.current || busy} onClick={() => send(null, q)}>{q}</button>
              ))}
            </div>
          </>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`} style={m.error ? { color: "var(--error)" } : undefined}>
            <span className="tag">{m.role === "you" ? "you" : m.error ? "error" : "assistant"}</span>
            {m.text}
          </div>
        ))}
        {busy && <div className="msg ai"><span className="tag">assistant</span>…</div>}
        <div ref={end} />
      </div>
      <form className="chatinput" onSubmit={(e) => send(e)}>
        <input
          className="prompt"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy || !cfg.current}
          placeholder={cfg.current ? "Ask about this file or your profile" : "Add your API key in settings"}
          aria-label="Ask the assistant"
        />
        {!cfg.current && <Link className="btn sm" href="/settings">Add key</Link>}
      </form>
      <div className="notes">
        <span className="label">Notes {notes !== savedNotes && <span className="status busy">· unsaved</span>}</span>
        <textarea
          className="textarea"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
          placeholder="e.g. Sent to Kaspi, 12 Nov. Use for backend roles."
        />
      </div>
    </div>
  );
}

function FileMenu({ isTex, texHref, onRename, onReplace, onDelete }: { isTex: boolean; texHref: string; onRename: () => void; onReplace: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  const item = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="btn sm ghost" aria-label="Document actions" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={{ width: 28, padding: 0, fontSize: 16 }}>⋯</button>
      {open && (
        <div className="menu" role="menu" style={{ top: 32, minWidth: 160 }}>
          <button onClick={item(onRename)}>Rename</button>
          <button onClick={item(onReplace)}>Replace file…</button>
          {isTex && <a href={texHref} onClick={() => setOpen(false)}>Download .tex</a>}
          <button onClick={item(onDelete)} style={{ color: "var(--error)" }}>Delete</button>
        </div>
      )}
    </div>
  );
}
