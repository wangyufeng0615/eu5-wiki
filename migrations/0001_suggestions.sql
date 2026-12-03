CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  game TEXT NOT NULL,
  kind TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  lang TEXT NOT NULL,
  entry_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'correction',
  suggested_text TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  admin_note TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_suggestions_status_created
  ON suggestions(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_suggestions_entry
  ON suggestions(game, kind, entry_id, lang);

CREATE INDEX IF NOT EXISTS idx_suggestions_ip_created
  ON suggestions(ip_hash, created_at DESC);
