import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const fixtures = sqliteTable("fixtures", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  fixtureKey: text("fixture_key").notNull().unique(),
  competition: text("competition", { enum: ["ligat-haal", "state-cup", "england"] }).notNull(),
  homeEn: text("home_en").notNull(),
  awayEn: text("away_en").notNull(),
  homeHe: text("home_he").notNull(),
  awayHe: text("away_he").notNull(),
  kickoffAt: integer("kickoff_at", { mode: "timestamp_ms" }).notNull(),
  oddsHome: real("odds_home").notNull(),
  oddsDraw: real("odds_draw").notNull(),
  oddsAway: real("odds_away").notNull(),
  oddsOver: real("odds_over").notNull(),
  oddsUnder: real("odds_under").notNull(),
  oddsBttsYes: real("odds_btts_yes").notNull(),
  oddsBttsNo: real("odds_btts_no").notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});

export const wallet = sqliteTable("wallet", {
  id: integer("id").primaryKey(),
  balance: integer("balance").notNull(),
  totalStaked: integer("total_staked").notNull().default(0),
  totalWon: integer("total_won").notNull().default(0),
  lastBonusAt: integer("last_bonus_at", { mode: "timestamp_ms" }),
  bonusStreak: integer("bonus_streak").notNull().default(0),
  lastSpinAt: integer("last_spin_at", { mode: "timestamp_ms" }),
});

export const standings = sqliteTable("standings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  competition: text("competition", { enum: ["ligat-haal", "england"] }).notNull(),
  position: integer("position").notNull(),
  teamEn: text("team_en").notNull(),
  teamHe: text("team_he").notNull(),
  played: integer("played").notNull(),
  won: integer("won").notNull(),
  drawn: integer("drawn").notNull(),
  lost: integer("lost").notNull(),
  goalsFor: integer("goals_for").notNull(),
  goalsAgainst: integer("goals_against").notNull(),
  points: integer("points").notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});

export const slips = sqliteTable("slips", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  stake: integer("stake").notNull(),
  totalOdds: real("total_odds").notNull(),
  potential: integer("potential").notNull(),
  status: text("status", { enum: ["pending", "won", "lost", "cashed"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  settledAt: integer("settled_at", { mode: "timestamp_ms" }),
});

export const slipPicks = sqliteTable("slip_picks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slipId: integer("slip_id").notNull(),
  competition: text("competition").notNull(),
  homeHe: text("home_he").notNull(),
  awayHe: text("away_he").notNull(),
  homeEn: text("home_en").notNull(),
  awayEn: text("away_en").notNull(),
  kickoffAt: integer("kickoff_at", { mode: "timestamp_ms" }).notNull(),
  market: text("market", {
    enum: ["1x2", "over-under", "btts", "exact-score", "boost", "double-chance", "over-under-15", "over-under-35"],
  }).notNull(),
  pick: text("pick").notNull(),
  pickLabel: text("pick_label").notNull(),
  odds: real("odds").notNull(),
  result: text("result", { enum: ["pending", "won", "lost"] }).notNull().default("pending"),
  score: text("score"),
});
