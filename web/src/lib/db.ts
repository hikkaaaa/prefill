import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = process.env.PREFILL_DATA_DIR ?? path.join(process.cwd(), "data");
export const FILES_DIR = path.join(DATA_DIR, "files");

const globalForDb = globalThis as unknown as { __prefillDb?: Database.Database };

function open(): Database.Database {
  fs.mkdirSync(FILES_DIR, { recursive: true });
  const db = new Database(path.join(DATA_DIR, "prefill.db"), { timeout: 10_000 });
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,            -- sha256 of the token
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,             -- 'web' | 'ext'
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS answers (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      kind TEXT NOT NULL,             -- 'cv' | 'cover_letter' | 'other'
      filename TEXT NOT NULL,
      mime TEXT NOT NULL,
      content TEXT,                   -- LaTeX source for .tex documents
      has_file INTEGER NOT NULL DEFAULT 0, -- 1 when files/<id> exists (uploaded or compiled PDF)
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS documents_user ON documents(user_id);
    CREATE INDEX IF NOT EXISTS answers_user ON answers(user_id);
  `);
  try { db.exec("ALTER TABLE documents ADD COLUMN notes TEXT NOT NULL DEFAULT ''"); } catch {}
  return db;
}

function instance() {
  return globalForDb.__prefillDb ?? (globalForDb.__prefillDb = open());
}

/** Opened lazily on first use so `next build` workers never touch the database file. */
export const db = new Proxy({} as Database.Database, {
  get(_t, prop) {
    const d = instance();
    const v = d[prop as keyof Database.Database];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(d) : v;
  },
});

export function filePath(docId: string) {
  return path.join(FILES_DIR, docId);
}
