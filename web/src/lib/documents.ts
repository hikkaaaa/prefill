import fs from "node:fs/promises";
import { db, filePath } from "./db";

export type DocRow = {
  id: string;
  user_id: string;
  label: string;
  kind: "cv" | "cover_letter" | "other";
  filename: string;
  mime: string;
  content: string | null;
  has_file: number;
  notes: string;
  updated_at: number;
};

export const KINDS = ["cv", "cover_letter", "other"] as const;

export function getDoc(id: string, userId: string): DocRow | undefined {
  return db.prepare("SELECT * FROM documents WHERE id = ? AND user_id = ?").get(id, userId) as DocRow | undefined;
}

export function summary(d: DocRow) {
  return {
    id: d.id,
    label: d.label,
    kind: d.kind,
    filename: d.filename,
    mime: d.mime,
    is_tex: d.content !== null,
    has_file: !!d.has_file,
    updated_at: d.updated_at,
  };
}

export function slug(s: string) {
  return s.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "document";
}

export async function writeFile(id: string, data: Buffer) {
  await fs.writeFile(filePath(id), data);
}

export async function removeFile(id: string) {
  await fs.rm(filePath(id), { force: true });
}
