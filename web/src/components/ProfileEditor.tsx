"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { emptyProfile, FIELD_GROUPS, type Profile } from "@/lib/profile";

type Edu = Profile["education"][number];
type Work = Profile["work"][number];

export function ProfileEditor() {
  const [p, setP] = useState<Profile | null>(null);
  const [state, setState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const loaded = useRef(false);

  useEffect(() => {
    api<Profile>("/api/profile").then((d) => {
      setP({ ...emptyProfile(), ...d });
      loaded.current = true;
    });
  }, []);

  function update(fn: (p: Profile) => Profile) {
    setP((cur) => (cur ? fn(cur) : cur));
    setState("dirty");
  }

  async function save() {
    if (!p) return;
    setState("saving");
    try {
      await api("/api/profile", { method: "PUT", json: p });
      setState("saved");
    } catch {
      setState("error");
    }
  }

  // autosave 800 ms after the last edit
  useEffect(() => {
    if (state !== "dirty") return;
    const t = setTimeout(save, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, state]);

  useEffect(() => {
    const onKey =(e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!p) return <div className="page muted">Loading…</div>;

  const setField = (k: string, v: string) => update((c) => ({ ...c, fields: { ...c.fields, [k]: v } }));
  const patch = <K extends "education" | "work" | "custom">(key: K, i: number, part: Partial<Profile[K][number]>) =>
    update((c) => ({ ...c, [key]: c[key].map((x, j) => (j === i ? { ...x, ...part } : x)) }));
  const remove = (key: "education" | "work" | "custom", i: number) =>
    update((c) => ({ ...c, [key]: c[key].filter((_, j) => j !== i) }));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Profile</h1>
          <p>Your master details. The extension reads these when it fills a form.</p>
        </div>
        <div className="row">
          <span className={`status ${state === "error" ? "err" : state === "saved" ? "ok" : "busy"}`}>
            {state === "saved" ? "● saved" : state === "saving" ? "saving…" : state === "error" ? "save failed" : "unsaved changes"}
          </span>
          <button className="btn primary" onClick={save} disabled={state === "saving" || state === "saved"}>Save</button>
        </div>
      </div>

      {FIELD_GROUPS.map((g) => (
        <section key={g.title} className="panel section">
          <span className="label">{g.title}</span>
          <div className="grid2">
            {g.fields.map((f) => (
              <label key={f.key} className={`field ${f.wide ? "wide" : ""}`}>
                <span className="label">{f.label}</span>
                {f.wide && f.key === "summary" ? (
                  <textarea className="textarea" value={p.fields[f.key] ?? ""} onChange={(e) => setField(f.key, e.target.value)} />
                ) : (
                  <input className="input" value={p.fields[f.key] ?? ""} onChange={(e) => setField(f.key, e.target.value)} />
                )}
              </label>
            ))}
          </div>
        </section>
      ))}

      <section className="panel section">
        <div className="row"><span className="label">Education</span><div className="spacer" />
          <button className="btn sm" onClick={() => update((c) => ({ ...c, education: [...c.education, { school: "", degree: "", field: "", start: "", end: "", notes: "" }] }))}>+ Add</button>
        </div>
        {p.education.map((e: Edu, i) => (
          <div key={i} className="item-card">
            <div className="grid2">
              <Txt label="School" v={e.school} on={(v) => patch("education", i, { school: v })} />
              <Txt label="Degree" v={e.degree} on={(v) => patch("education", i, { degree: v })} />
              <Txt label="Field of study" v={e.field} on={(v) => patch("education", i, { field: v })} />
              <div className="grid2">
                <Txt label="Start" v={e.start} on={(v) => patch("education", i, { start: v })} />
                <Txt label="End" v={e.end} on={(v) => patch("education", i, { end: v })} />
              </div>
            </div>
            <Txt label="Notes (GPA, honours…)" v={e.notes} on={(v) => patch("education", i, { notes: v })} />
            <button className="btn sm ghost danger" style={{ justifySelf: "start" }} onClick={() => remove("education", i)}>Remove</button>
          </div>
        ))}
      </section>

      <section className="panel section">
        <div className="row"><span className="label">Work history</span><div className="spacer" />
          <button className="btn sm" onClick={() => update((c) => ({ ...c, work: [...c.work, { company: "", role: "", start: "", end: "", description: "" }] }))}>+ Add</button>
        </div>
        {p.work.map((w: Work, i) => (
          <div key={i} className="item-card">
            <div className="grid2">
              <Txt label="Company" v={w.company} on={(v) => patch("work", i, { company: v })} />
              <Txt label="Role" v={w.role} on={(v) => patch("work", i, { role: v })} />
              <Txt label="Start" v={w.start} on={(v) => patch("work", i, { start: v })} />
              <Txt label="End" v={w.end} on={(v) => patch("work", i, { end: v })} />
            </div>
            <label className="field">
              <span className="label">Description</span>
              <textarea className="textarea" value={w.description} onChange={(e) => patch("work", i, { description: e.target.value })} />
            </label>
            <button className="btn sm ghost danger" style={{ justifySelf: "start" }} onClick={() => remove("work", i)}>Remove</button>
          </div>
        ))}
      </section>

      <section className="panel section">
        <div className="row"><span className="label">Custom fields</span><div className="spacer" />
          <button className="btn sm" onClick={() => update((c) => ({ ...c, custom: [...c.custom, { label: "", value: "" }] }))}>+ Add</button>
        </div>
        <p className="muted" style={{ margin: 0 }}>Anything else forms ask for: visa status, references, pronouns, driving licence…</p>
        {p.custom.map((c, i) => (
          <div key={i} className="row" style={{ alignItems: "flex-start" }}>
            <input className="input" style={{ maxWidth: 220 }} placeholder="Label" value={c.label} onChange={(e) => patch("custom", i, { label: e.target.value })} />
            <textarea className="textarea" style={{ minHeight: 36 }} placeholder="Value" value={c.value} onChange={(e) => patch("custom", i, { value: e.target.value })} />
            <button className="btn sm ghost danger" onClick={() => remove("custom", i)} aria-label="Remove field">✕</button>
          </div>
        ))}
      </section>
    </div>
  );
}

function Txt({ label, v, on }: { label: string; v: string; on: (v: string) => void }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <input className="input" value={v} onChange={(e) => on(e.target.value)} />
    </label>
  );
}
