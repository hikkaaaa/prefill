(() => {
  // ───────────── bridge: lets the prefill_ website hand its connection details to the extension ─────────────
  if (window === window.top && document.querySelector('meta[name="prefill-app"]')) {
    window.addEventListener("message", async (e) => {
      if (e.source !== window || e.origin !== location.origin || e.data?.source !== "prefill-web") return;
      const { type, payload } = e.data;
      if (type === "connect") {
        const stored = await chrome.runtime.sendMessage({ type: "storedOrigin" });
        if (stored !== location.origin && !confirm(`Connect the prefill_ extension to ${location.origin}?`)) {
          window.postMessage({ source: "prefill-ext", type: "declined" }, location.origin);
          return;
        }
      }
      const r = await chrome.runtime.sendMessage({ type: "bridge", kind: type, origin: location.origin, payload });
      if (r?.ok) window.postMessage({ source: "prefill-ext", type: "connected" }, location.origin);
    });
  }

  // ───────────── form scanning and filling ─────────────
  const SKIP_TYPES = new Set(["hidden", "submit", "button", "image", "reset", "password", "search"]);
  const registry = new Map(); // id -> element(s)
  let overlay;

  const text = (el) => (el?.textContent || "").replace(/\s+/g, " ").trim();

  function visible(el) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  }

  function labelFor(el) {
    const parts = [];
    if (el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l) parts.push(text(l));
    }
    const wrap = el.closest("label");
    if (wrap) parts.push(text(wrap));
    const aria = el.getAttribute("aria-label");
    if (aria) parts.push(aria);
    const by = el.getAttribute("aria-labelledby");
    if (by) parts.push(by.split(/\s+/).map((i) => text(document.getElementById(i))).join(" "));
    if (!parts.join("").trim()) {
      // fall back to nearby text: walk up a few levels looking for a label/legend/heading-like node
      let p = el.parentElement;
      for (let i = 0; i < 4 && p && !parts.join("").trim(); i++, p = p.parentElement) {
        const l = p.querySelector("label, legend, [class*='label' i], [class*='question' i]");
        if (l && !l.contains(el)) parts.push(text(l));
      }
    }
    return parts.join(" ").slice(0, 300).trim();
  }

  function groupLabel(el) {
    const fs = el.closest("fieldset");
    const legend = fs?.querySelector("legend");
    return legend ? text(legend).slice(0, 300) : labelFor(el);
  }

  function scan() {
    registry.clear();
    const fields = [];
    const seenGroups = new Set();
    let n = 0;
    const els = document.querySelectorAll("input, textarea, select");
    for (const el of els) {
      const tag = el.tagName.toLowerCase();
      const type = tag === "input" ? (el.type || "text").toLowerCase() : tag;
      if (SKIP_TYPES.has(type) || el.disabled || el.readOnly) continue;
      if (type !== "file" && !visible(el)) continue;

      if (type === "radio") {
        const key = `${el.form ? [...document.forms].indexOf(el.form) : "x"}|${el.name}`;
        if (!el.name || seenGroups.has(key)) continue;
        seenGroups.add(key);
        const radios = [...document.querySelectorAll(`input[type=radio]`)].filter((r) => r.name === el.name && r.form === el.form);
        const id = String(n++);
        registry.set(id, radios);
        fields.push({
          id,
          type: "radio",
          label: groupLabel(el),
          options: radios.map((r) => labelFor(r) || r.value),
          prefilled: radios.some((r) => r.checked),
        });
        continue;
      }
      const id = String(n++);
      registry.set(id, [el]);
      const f = {
        id,
        type,
        label: labelFor(el),
        name: el.name || el.id || undefined,
        placeholder: el.placeholder || undefined,
        required: el.required || el.getAttribute("aria-required") === "true" || undefined,
        autocomplete: el.autocomplete && el.autocomplete !== "off" ? el.autocomplete : undefined,
        prefilled: type !== "file" && type !== "checkbox" && el.value ? true : undefined,
      };
      if (type === "select") f.options = [...el.options].filter((o) => o.value !== "").map((o) => text(o));
      if (type === "checkbox") f.prefilled = el.checked || undefined;
      fields.push(f);
    }
    return fields;
  }

  function setNative(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function norm(s) {
    return String(s).toLowerCase().replace(/\s+/g, " ").trim();
  }

  function fileFrom({ name, mime, b64 }) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], name, { type: mime });
  }

  function chip(el, status) {
    if (!overlay) {
      const host = document.createElement("div");
      host.style.cssText = "position:absolute;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none";
      overlay = host.attachShadow({ mode: "open" });
      overlay.innerHTML = `<style>
        .c{position:absolute;transform:translateY(-50%);font:400 11px/18px ui-monospace,Menlo,monospace;padding:0 6px;border-radius:4px;white-space:nowrap}
        .filled{background:#1f2a0c;color:#c6f24e}.suggested{background:#0f2533;color:#5cc8ff}.review{background:#2b2010;color:#ffb86b}
      </style>`;
      document.documentElement.appendChild(host);
    }
    const r = el.getBoundingClientRect();
    const d = document.createElement("span");
    d.className = `c ${status}`;
    d.textContent = status === "filled" ? "✓ filled" : status === "suggested" ? "◐ suggested" : "! review";
    d.style.left = `${r.right + scrollX - 80}px`;
    d.style.top = `${r.top + scrollY}px`;
    overlay.appendChild(d);
    const color = status === "filled" ? "#c6f24e" : status === "suggested" ? "#5cc8ff" : "#ffb86b";
    el.style.outline = `2px solid ${color}`;
    el.style.outlineOffset = "1px";
  }

  function apply(items) {
    const totals = { filled: 0, suggested: 0, review: 0 };
    for (const item of items) {
      const els = registry.get(item.id);
      if (!els) continue;
      const first = els[0];
      let ok = false;
      try {
        if (item.status === "review" || (item.value == null && !item.file)) {
          chip(first, "review");
          totals.review++;
          continue;
        }
        const type = first.type;
        if (item.file && type === "file") {
          const dt = new DataTransfer();
          dt.items.add(fileFrom(item.file));
          first.files = dt.files;
          first.dispatchEvent(new Event("input", { bubbles: true }));
          first.dispatchEvent(new Event("change", { bubbles: true }));
          ok = true;
        } else if (first instanceof HTMLSelectElement) {
          const want = norm(item.value);
          const opt = [...first.options].find((o) => norm(o.textContent) === want || norm(o.value) === want) ?? [...first.options].find((o) => want && norm(o.textContent).includes(want));
          if (opt) {
            setNative(first, opt.value);
            ok = true;
          }
        } else if (type === "radio") {
          const want = norm(item.value);
          const r = els.find((x) => norm(labelFor(x) || x.value) === want || norm(x.value) === want);
          if (r) {
            r.click();
            ok = true;
          }
        } else if (type === "checkbox") {
          if (!!item.value !== first.checked) first.click();
          ok = true;
        } else {
          first.focus();
          setNative(first, String(item.value));
          ok = true;
        }
      } catch {}
      if (ok) {
        const st = item.status === "suggested" ? "suggested" : "filled";
        chip(first, st);
        totals[st]++;
      } else {
        chip(first, "review");
        totals.review++;
      }
    }
    return totals;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
    if (msg.type === "scan") {
      respond({ fields: scan() });
    } else if (msg.type === "apply") {
      respond(apply(msg.items));
    }
  });
})();
