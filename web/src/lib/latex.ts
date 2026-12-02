import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

type Engine = { name: "tectonic" | "pdflatex"; bin: string };
let cached: Engine | null | undefined;

async function which(bin: string): Promise<string | null> {
  const dirs = (process.env.PATH ?? "").split(path.delimiter).concat(["/opt/homebrew/bin", "/usr/local/bin", "/Library/TeX/texbin"]);
  for (const d of dirs) {
    const p = path.join(d, bin);
    try {
      await fs.access(p, fs.constants.X_OK);
      return p;
    } catch {}
  }
  return null;
}

export async function findEngine(): Promise<Engine | null> {
  if (cached !== undefined) return cached;
  const t = await which("tectonic");
  if (t) return (cached = { name: "tectonic", bin: t });
  const p = await which("pdflatex");
  if (p) return (cached = { name: "pdflatex", bin: p });
  return (cached = null);
}

export type CompileResult =
  | { ok: true; pdf: Buffer; ms: number }
  | { ok: false; error: string; log: string; unavailable?: boolean };

/**
 * Jake's Resume uses pdfTeX-only primitives. Guard them so the same source also compiles under
 * XeTeX (tectonic). Already-guarded lines and other engines are left alone.
 */
export function portable(source: string): string {
  return source
    .replace(/^(?!.*\\ifdefined\\XeTeXversion)([ \t]*)\\input\{glyphtounicode\}/m, "$1\\ifdefined\\XeTeXversion\\else\\input{glyphtounicode}\\fi")
    .replace(/^(?!.*\\ifdefined\\XeTeXversion)([ \t]*)\\pdfgentounicode\s*=\s*1/m, "$1\\ifdefined\\XeTeXversion\\else\\pdfgentounicode=1\\fi");
}

export async function compileLatex(source: string): Promise<CompileResult> {
  const engine = await findEngine();
  if (!engine) {
    return {
      ok: false,
      unavailable: true,
      error: "No LaTeX compiler found. Install one with `brew install tectonic`, then restart the server.",
      log: "",
    };
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "prefill-tex-"));
  const started = Date.now();
  try {
    await fs.writeFile(path.join(dir, "main.tex"), portable(source));
    const args =
      engine.name === "tectonic"
        ? ["-X", "compile", "--untrusted", "main.tex"]
        : ["-interaction=nonstopmode", "-halt-on-error", "-no-shell-escape", "main.tex"];
    let log = "";
    try {
      const { stdout, stderr } = await run(engine.bin, args, { cwd: dir, timeout: 60_000, maxBuffer: 8 * 1024 * 1024 });
      log = stdout + stderr;
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string; message: string };
      log = (err.stdout ?? "") + (err.stderr ?? "") || err.message;
      return { ok: false, error: firstError(log), log };
    }
    const pdf = await fs.readFile(path.join(dir, "main.pdf"));
    return { ok: true, pdf, ms: Date.now() - started };
  } catch (e) {
    return { ok: false, error: (e as Error).message, log: "" };
  } finally {
    fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function firstError(log: string): string {
  const lines = log.split("\n");
  const bang = lines.findIndex((l) => l.startsWith("!") || /^error:/i.test(l));
  if (bang >= 0) return lines.slice(bang, bang + 3).join(" ").trim();
  return lines.filter(Boolean).slice(-3).join(" ").trim() || "Compile failed";
}
