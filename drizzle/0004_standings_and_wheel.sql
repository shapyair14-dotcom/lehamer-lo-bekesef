ALTER TABLE wallet ADD COLUMN last_spin_at integer;
--> statement-breakpoint
CREATE TABLE standings (
  id integer PRIMARY KEY AUTOINCREMENT,
  competition text NOT NULL,
  position integer NOT NULL,
  team_en text NOT NULL,
  team_he text NOT NULL,
  played integer NOT NULL,
  won integer NOT NULL,
  drawn integer NOT NULL,
  lost integer NOT NULL,
  goals_for integer NOT NULL,
  goals_against integer NOT NULL,
  points integer NOT NULL,
  fetched_at integer NOT NULL
);
