-- Waitlist sign-ups. Plain DDL only: lib/db.ts migrate() owns the
-- transaction and the PRAGMA user_version bump.
CREATE TABLE waitlist (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL CHECK (city IN ('highlands-ranch','santa-monica','hoboken')),
  level TEXT NOT NULL CHECK (level IN ('new','mid','pro')),
  created_at TEXT NOT NULL
);

CREATE INDEX waitlist_city ON waitlist(city);
