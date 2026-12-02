"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Answer = { id: string; question: string; answer: string; updated_at: number };

export function AnswersBank() {
  const [items, setItems] = useState<Answer[] | null>(null);
  const [q, setQ] = useState("");
  const [dirty, setDirty] = useState<Set<string>>(new Set());

  useEffect(() => {
    api<Answer[]>("/api/answers").then(setItems);
  }, []);

  async function add() {
    const a = await api<Answer>("/api/answers", { method: "POST", json: { question: "", answer: "" } });
    setItems((cur) => [a, ...(cur ?? [])]);
  }
  function edit(id: string, part: Partial<Answer>) {
    setItems((cur) => cur!.map((x) => (x.id === id ? { ...x, ...part } : x)));
    setDirty((d) => new Set(d).add(id));
  }
  async function save(a: Answer) {
    await api(`/api/answers/${a.id}`, { method: "PUT", json: { question: a.question, answer: a.answer } });
    setDirty((d) => {
      const n = new Set(d);
      n.delete(a.id);
      return n;
    });
  }
  async function del(id: string) {
    if (!confirm("Delete this answer?")) return;
    await api(`/api/answers/${id}`, { method: "DELETE" });
    setItems((cur) => cur!.filter((x) => x.id !== id));
  }

  const shown = (items ?? []).filter((a) => (a.question + a.answer).toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Answers</h1>
          <p>Pre-written answers to questions that keep coming up. The extension matches them to form fields.</p>
        </div>
        <button className="btn primary" onClick={add}>+ New answer</button>
      </div>
      <input className="input" placeholder="Search answers" value={q} onChange={(e) => setQ(e.target.value)} />
      {items === null && <div className="muted">Loading…</div>}
      {items?.length === 0 && (
        <div className="panel section muted">
          Nothing here yet. Add the questions you re-type most: “Why do you want to work here?”, “Describe a challenge you overcame”, “Why this programme?”
        </div>
      )}
      {shown.map((a) => (
        <div key={a.id} className="panel section">
          <label className="field">
            <span className="label">Question</span>
            <input className="input" value={a.question} onChange={(e) => edit(a.id, { question: e.target.value })} placeholder="e.g. Why do you want to work here?" />
          </label>
          <label className="field">
            <span className="label">Answer</span>
            <textarea className="textarea" rows={5} value={a.answer} onChange={(e) => edit(a.id, { answer: e.target.value })} />
          </label>
          <div className="row">
            <button className="btn sm primary" disabled={!dirty.has(a.id)} onClick={() => save(a)}>Save</button>
            {dirty.has(a.id) && <span className="status busy">unsaved changes</span>}
            <div className="spacer" />
            <button className="btn sm ghost danger" onClick={() => del(a.id)}>Delete</button>
          </div>
        </div>
      ))}
    </div>
  );
}
