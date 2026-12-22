ALTER TABLE wallet ADD COLUMN last_bonus_at INTEGER;
--> statement-breakpoint
ALTER TABLE wallet ADD COLUMN bonus_streak INTEGER NOT NULL DEFAULT 0;
