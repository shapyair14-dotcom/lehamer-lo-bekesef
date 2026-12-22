DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE fixtures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fixture_key TEXT NOT NULL UNIQUE,
  competition TEXT NOT NULL,
  home_en TEXT NOT NULL,
  away_en TEXT NOT NULL,
  home_he TEXT NOT NULL,
  away_he TEXT NOT NULL,
  kickoff_at INTEGER NOT NULL,
  odds_home REAL NOT NULL,
  odds_draw REAL NOT NULL,
  odds_away REAL NOT NULL,
  odds_over REAL NOT NULL,
  odds_under REAL NOT NULL,
  odds_btts_yes REAL NOT NULL,
  odds_btts_no REAL NOT NULL,
  fetched_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE wallet (
  id INTEGER PRIMARY KEY,
  balance INTEGER NOT NULL,
  total_staked INTEGER NOT NULL DEFAULT 0,
  total_won INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE slips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stake INTEGER NOT NULL,
  total_odds REAL NOT NULL,
  potential INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  settled_at INTEGER
);
--> statement-breakpoint
CREATE TABLE slip_picks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slip_id INTEGER NOT NULL,
  competition TEXT NOT NULL,
  home_he TEXT NOT NULL,
  away_he TEXT NOT NULL,
  home_en TEXT NOT NULL,
  away_en TEXT NOT NULL,
  kickoff_at INTEGER NOT NULL,
  market TEXT NOT NULL,
  pick TEXT NOT NULL,
  pick_label TEXT NOT NULL,
  odds REAL NOT NULL,
  result TEXT NOT NULL DEFAULT 'pending',
  score TEXT
);
