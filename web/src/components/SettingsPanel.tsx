"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { chat, clearAiConfig, DEFAULTS, loadAiConfig, maskKey, postToExtension, saveAiConfig, type AiConfig } from "@/lib/ai";

export function SettingsPanel({ email }: { email: string }) {
  const [provider, setProvider] = useState<AiConfig["provider"]>("anthropic");
  const [model, setModel] = useState(DEFAULTS.anthropic.model);
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [savedKey, setSavedKey] = useState("");
  const [remember, setRemember] = useState(true);
  const [msg, setMsg] = useState<{ kind: "ok" | "err" | "busy"; text: string } | null>(null);
  const [ext, setExt] = useState<{ kind: "ok" | "err" | "busy"; text: string } | null>(null);

  useEffect(() => {
    const c = loadAiConfig();
    if (c) {
      setProvider(c.provider);
      setModel(c.model);
      setBaseUrl(c.baseUrl ?? "");
      setSavedKey(c.apiKey);
      setRemember(c.remember);
    }
    const onMsg = (e: MessageEvent) => {
      if (e.source !== window || e.data?.source !== "prefill-ext") return;
      if (e.data.type === "connected") setExt({ kind: "ok", text: "Extension connected and synced." });
      if (e.data.type === "declined") setExt({ kind: "err", text: "Connection was declined in the extension." });
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const current = (): AiConfig | null => {
    const key = apiKey || savedKey;
    if (!key) return null;
    return { provider, model: model.trim() || DEFAULTS[provider].model, apiKey: key, baseUrl: provider === "openai" ? baseUrl.trim() || undefined : undefined };
  };

  function save() {
    const cfg = current();
    if (!cfg) return setMsg({ kind: "err", text: "Enter an API key first." });
    saveAiConfig(cfg, remember);
    setSavedKey(cfg.apiKey);
    setApiKey("");
    postToExtension("sync", { ai: cfg });
    setMsg({ kind: "ok", text: "Saved in this browser." });
  }

  async function test() {
    const cfg = current();
    if (!cfg) return setMsg({ kind: "err", text: "Enter an API key first." });
    setMsg({ kind: "busy", text: "Testing…" });
    try {
      await chat(cfg, "Reply with the single word: ok", "ping", 16);
      setMsg({ kind: "ok", text: `${cfg.model} responded.` });
    } catch (e) {
      setMsg({ kind: "err", text: (e as Error).message });
    }
  }

  function forget() {
    clearAiConfig();
    setSavedKey("");
    setApiKey("");
    setMsg({ kind: "ok", text: "Key removed from this browser." });
    postToExtension("sync", { ai: null });
  }

  async function connect() {
    setExt({ kind: "busy", text: "Waiting for the extension…" });
    try {
      const { token } = await api<{ token: string }>("/api/extension/token", { method: "POST" });
      postToExtension("connect", { origin: window.location.origin, token, email, ai: current() });
      setTimeout(() => setExt((s) => (s?.kind === "busy" ? { kind: "err", text: "No response. Is the prefill_ extension installed and enabled?" } : s)), 3000);
    } catch (e) {
      setExt({ kind: "err", text: (e as Error).message });
    }
  }

  const cls = (k?: string) => (k === "ok" ? "status ok" : k === "err" ? "status err" : "status busy");

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>AI &amp; extension</h1>
          <p>Bring your own key. It stays in this browser and goes straight to your provider.</p>
        </div>
      </div>

      <section className="panel section">
        <span className="label">AI provider</span>
        <div className="grid2">
          <label className="field">
            <span className="label">Provider</span>
            <select
              className="select"
              value={provider}
              onChange={(e) => {
                const p = e.target.value as AiConfig["provider"];
                setProvider(p);
                setModel(DEFAULTS[p].model);
              }}
            >
              <option value="anthropic">Anthropic</option>
              <option value="openai">OpenAI / OpenAI-compatible</option>
            </select>
          </label>
          <label className="field">
            <span className="label">Model</span>
            <input className="input mono" list="models" value={model} onChange={(e) => setModel(e.target.value)} />
            <datalist id="models">{DEFAULTS[provider].models.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          {provider === "openai" && (
            <label className="field wide">
              <span className="label">Base URL (optional — OpenRouter, local server…)</span>
              <input className="input mono" placeholder={DEFAULTS.openai.baseUrl} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
            </label>
          )}
          <label className="field wide">
            <span className="label">API key</span>
            <input
              className="input mono"
              type="password"
              autoComplete="off"
              placeholder={savedKey ? maskKey(savedKey) : "sk-…"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              style={apiKey ? { borderColor: "var(--lime)" } : undefined}
            />
          </label>
        </div>
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Remember on this device <span className="muted">(otherwise it is forgotten when the tab closes)</span></span>
        </label>
        <div className="row">
          <button className="btn primary" onClick={save}>Save</button>
          <button className="btn" onClick={test}>Test</button>
          {savedKey && <button className="btn ghost danger" onClick={forget}>Remove key</button>}
          {msg && <span className={cls(msg.kind)}>{msg.text}</span>}
        </div>
      </section>

      <section className="panel section">
        <span className="label">Chrome extension</span>
        <p style={{ margin: 0 }}>
          Link the extension to this account. It then pulls your profile, answers and files from here, and receives your AI
          settings from this page. The key is passed to the extension on this device only; it is never sent to the prefill_ server.
        </p>
        <div className="row">
          <button className="btn primary" onClick={connect}>Connect extension</button>
          {ext && <span className={cls(ext.kind)}>{ext.text}</span>}
        </div>
      </section>
    </div>
  );
}
