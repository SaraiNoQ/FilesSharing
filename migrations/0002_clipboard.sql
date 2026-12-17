CREATE TABLE clipboard_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX clipboard_entries_created ON clipboard_entries(created_at);
