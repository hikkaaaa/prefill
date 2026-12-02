"use client";
import { useMemo, useRef, type ReactNode } from "react";

const FORMATTING = new Set([
  "textbf", "textit", "emph", "underline", "small", "large", "Large", "LARGE", "Huge", "huge", "scshape", "bf", "it",
  "bfseries", "itshape", "textsc", "tiny", "footnotesize", "normalsize", "centering", "raggedright",
]);
// comment | command | placeholder like [Company] (not an option arg directly after a command)
const TOKEN = /((?<!\\)%.*$)|(\\[a-zA-Z@]+\*?)|((?<![\w}\\\]])\[[^\]\n]*\])/g;

function highlightLine(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of line.matchAll(TOKEN)) {
    const at = m.index!;
    if (at > last) out.push(line.slice(last, at));
    const [text, comment, cmd] = m;
    const cls = comment ? "tk-cm" : cmd ? (FORMATTING.has(text.slice(1).replace("*", "")) ? "tk-fmt" : "tk-cmd") : "tk-ph";
    out.push(<span key={i++} className={cls}>{text}</span>);
    last = at + text.length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

export function LatexEditor({
  value,
  onChange,
  cursorLine,
  onCursorLine,
}: {
  value: string;
  onChange: (v: string) => void;
  cursorLine: number;
  onCursorLine: (n: number) => void;
}) {
  const pre = useRef<HTMLPreElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => value.split("\n"), [value]);
  const rendered = useMemo(() => lines.map((l) => highlightLine(l)), [lines]);

  function syncScroll(e: React.UIEvent<HTMLTextAreaElement>) {
    const t = e.currentTarget;
    if (pre.current) {
      pre.current.scrollTop = t.scrollTop;
      pre.current.scrollLeft = t.scrollLeft;
    }
    if (gutter.current) gutter.current.scrollTop = t.scrollTop;
  }
  function reportCursor(e: React.SyntheticEvent<HTMLTextAreaElement>) {
    const t = e.currentTarget;
    const n = t.value.slice(0, t.selectionStart).split("\n").length;
    if (n !== cursorLine) onCursorLine(n);
  }

  return (
    <div className="code">
      <div className="gutter" ref={gutter} aria-hidden="true">
        {lines.map((_, i) => (
          <div key={i} className={i + 1 === cursorLine ? "cur" : ""}>{i + 1}</div>
        ))}
        <div style={{ height: 40 }} />
      </div>
      <div className="stack">
        <pre ref={pre} aria-hidden="true">
          {rendered.map((nodes, i) => (
            <div key={i} className={`ln ${i + 1 === cursorLine ? "cur" : ""}`}>{nodes.length ? nodes : " "}</div>
          ))}
          <div style={{ height: 40 }} />
        </pre>
        <textarea
          aria-label="LaTeX source"
          value={value}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(e) => onChange(e.target.value)}
          onScroll={syncScroll}
          onSelect={reportCursor}
          onKeyUp={reportCursor}
          onClick={reportCursor}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              const t = e.currentTarget;
              const s = t.selectionStart;
              onChange(value.slice(0, s) + "  " + value.slice(t.selectionEnd));
              requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2));
            }
          }}
        />
      </div>
    </div>
  );
}
