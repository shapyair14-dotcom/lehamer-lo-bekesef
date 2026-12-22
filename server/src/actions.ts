// טופס הימורים — משחק ניחושים במטבעות וירטואליים בלבד.
// המשחקים והתוצאות אמיתיים (חיפוש חי + חילוץ), היחסים הם יחסי משחק
// שמחושבים מחוזק קבוצות ומסומנים ככאלה בממשק. אין כסף אמיתי בשום שלב.

import {
  defineAction,
  refreshEach,
  refreshStatus,
  refreshStatusSchema,
  z,
  type ActionsModule,
  type Ctx,
} from "@hatch/space-sdk";
import { asc, desc, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

const FIXTURES_REFRESH = "fixtures";
const STANDINGS_REFRESH = "standings";
const START_BALANCE = 1000;

// בונוס טופס משולב: 4+ ניחושים = +10% לזכייה, 6+ = +20%.
function comboBonusPct(pickCount: number): number {
  if (pickCount >= 6) return 20;
  if (pickCount >= 4) return 10;
  return 0;
}

// גלגל המזל היומי: מקטעים ומשקלים (השרת מגריל, הלקוח מסובב לאותו מקטע).
const WHEEL_SEGMENTS = [10, 25, 50, 10, 100, 25, 250, 50];
const WHEEL_WEIGHTS = [22, 20, 14, 22, 7, 20, 2, 14];

type Competition = "ligat-haal" | "state-cup" | "england";

const COMPETITIONS: { id: Competition; labelEn: string; query: (when: string) => string }[] = [
  {
    id: "ligat-haal",
    labelEn: "Israel Ligat HaAl (Israeli Premier League)",
    query: (when) => `Israel Ligat HaAl upcoming fixtures ${when} kickoff times`,
  },
  {
    id: "state-cup",
    labelEn: "Israel State Cup",
    query: (when) => `Israel State Cup upcoming fixtures ${when}`,
  },
  {
    id: "england",
    labelEn: "England Premier League",
    query: (when) => `England Premier League upcoming fixtures ${when} kickoff times`,
  },
];

// שם עברי + חוזק משחק (0-100) לחישוב יחסי המשחק.
const TEAMS: Record<string, { he: string; strength: number }> = {
  "maccabi tel aviv": { he: "מכבי תל אביב", strength: 88 },
  "maccabi haifa": { he: "מכבי חיפה", strength: 86 },
  "hapoel beer sheva": { he: "הפועל באר שבע", strength: 85 },
  "hapoel be er sheva": { he: "הפועל באר שבע", strength: 85 },
  "beitar jerusalem": { he: 'בית"ר ירושלים', strength: 82 },
  "hapoel tel aviv": { he: "הפועל תל אביב", strength: 80 },
  "maccabi netanya": { he: "מכבי נתניה", strength: 76 },
  "hapoel petah tikva": { he: "הפועל פתח תקווה", strength: 75 },
  "hapoel petach tikva": { he: "הפועל פתח תקווה", strength: 75 },
  "hapoel haifa": { he: "הפועל חיפה", strength: 74 },
  "maccabi petah tikva": { he: "מכבי פתח תקווה", strength: 74 },
  "maccabi petach tikva": { he: "מכבי פתח תקווה", strength: 74 },
  "bnei sakhnin": { he: "בני סכנין", strength: 73 },
  "hapoel jerusalem": { he: "הפועל ירושלים", strength: 72 },
  "hapoel katamon": { he: "הפועל ירושלים", strength: 72 },
  "ashdod": { he: "מ.ס. אשדוד", strength: 72 },
  "hapoel ironi kiryat shmona": { he: "עירוני קריית שמונה", strength: 71 },
  "ironi kiryat shmona": { he: "עירוני קריית שמונה", strength: 71 },
  "kiryat shmona": { he: "עירוני קריית שמונה", strength: 71 },
  "ironi tiberias": { he: "עירוני טבריה", strength: 70 },
  "maccabi bnei raina": { he: "מכבי בני ריינה", strength: 70 },
  "hapoel ramat gan": { he: "הפועל רמת גן", strength: 69 },
  "hapoel ramat gan givatayim": { he: "הפועל רמת גן", strength: 69 },
  "bnei yehuda": { he: "בני יהודה", strength: 65 },
  "hapoel rishon lezion": { he: "הפועל ראשון לציון", strength: 64 },
  "hapoel kfar saba": { he: "הפועל כפר סבא", strength: 63 },
  "maccabi herzliya": { he: "מכבי הרצליה", strength: 62 },
  "kafr qasim": { he: "מ.ס. כפר קאסם", strength: 62 },
  "sc kafr qasim": { he: "מ.ס. כפר קאסם", strength: 62 },
  "hapoel kfar shalem": { he: "הפועל כפר שלם", strength: 61 },
  "hapoel acre": { he: "הפועל עכו", strength: 60 },
  "hapoel raanana": { he: "הפועל רעננה", strength: 60 },
  "hapoel ra anana": { he: "הפועל רעננה", strength: 60 },
  "hapoel afula": { he: "הפועל עפולה", strength: 59 },
  "hapoel umm al fahm": { he: "הפועל אום אל פאחם", strength: 59 },
  "maccabi ahi nazareth": { he: "מכבי אחי נצרת", strength: 58 },
  "maccabi achi nazareth": { he: "מכבי אחי נצרת", strength: 58 },
  "ironi modiin": { he: "עירוני מודיעין", strength: 57 },
  "ironi modi in": { he: "עירוני מודיעין", strength: 57 },
  "maccabi yavne": { he: "מכבי יבנה", strength: 56 },
  "kiryat yam": { he: "קריית ים", strength: 56 },
  "kiryat yam sc": { he: "קריית ים", strength: 56 },
  "ironi nesher": { he: "עירוני נשר", strength: 55 },
  "maccabi kiryat gat": { he: "מכבי קריית גת", strength: 55 },
  "hapoel azor": { he: "הפועל אזור", strength: 54 },
  "maccabi kiryat malachi": { he: "מכבי קריית מלאכי", strength: 54 },
  "maccabi kiryat malakhi": { he: "מכבי קריית מלאכי", strength: 54 },
  "hapoel ironi acre": { he: "הפועל עכו", strength: 60 },
  "hapoel katamon jerusalem": { he: "הפועל ירושלים", strength: 72 },
  "hapoel kiryat yam": { he: "הפועל קריית ים", strength: 56 },
  // אנגליה
  "arsenal": { he: "ארסנל", strength: 92 },
  "manchester city": { he: "מנצ'סטר סיטי", strength: 91 },
  "liverpool": { he: "ליברפול", strength: 90 },
  "chelsea": { he: "צ'לסי", strength: 87 },
  "manchester united": { he: "מנצ'סטר יונייטד", strength: 85 },
  "newcastle united": { he: "ניוקאסל", strength: 85 },
  "tottenham hotspur": { he: "טוטנהאם", strength: 84 },
  "aston villa": { he: "אסטון וילה", strength: 84 },
  "brighton hove albion": { he: "ברייטון", strength: 80 },
  "nottingham forest": { he: "נוטינגהאם פורסט", strength: 79 },
  "fulham": { he: "פולהאם", strength: 78 },
  "crystal palace": { he: "קריסטל פאלאס", strength: 78 },
  "brentford": { he: "ברנטפורד", strength: 77 },
  "afc bournemouth": { he: "בורנמות'", strength: 77 },
  "bournemouth": { he: "בורנמות'", strength: 77 },
  "everton": { he: "אברטון", strength: 76 },
  "west ham united": { he: "ווסטהאם", strength: 75 },
  "leeds united": { he: "לידס", strength: 74 },
  "sunderland": { he: "סנדרלנד", strength: 73 },
  "wolverhampton wanderers": { he: "וולבס", strength: 72 },
  "ipswich town": { he: "איפסוויץ'", strength: 70 },
  "coventry city": { he: "קובנטרי", strength: 70 },
  "burnley": { he: "ברנלי", strength: 70 },
  "hull city": { he: "האל סיטי", strength: 69 },
};

function normalizeTeam(name: string): string {
  return name
    .toLowerCase()
    .replace(/[`'’.\-&]/g, " ")
    .replace(/\b(fc|afc)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function teamInfo(name: string, competition: Competition): { he: string; strength: number } {
  const known = TEAMS[normalizeTeam(name)];
  if (known) return known;
  // קבוצה לא מוכרת: בליגת העל זו כנראה עולה חדשה, בגביע קבוצת ליגה נמוכה.
  const strength = competition === "england" ? 74 : competition === "ligat-haal" ? 68 : 60;
  return { he: name.replace(/\s+FC$/i, ""), strength };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

// יחס כמו אצל סוכן הימורים: מרווח (overround) קטן + עיגול למדרגות מקובלות
// (עד 2.00 במאיות, 2–5 בחמישיות, 5–10 בעשיריות, מעל 10 בחצאים).
function bookOdds(p: number, margin: number, cap = 30): number {
  const raw = 1 / (clamp(p, 0.001, 0.985) * margin);
  const step = raw < 2 ? 0.01 : raw < 5 ? 0.05 : raw < 10 ? 0.1 : 0.5;
  return round2(clamp(Math.round(raw / step) * step, 1.03, cap));
}

// מודל שערים אחד לכל השווקים, כמו אצל סוכן אמיתי: מהפרש החוזק (כולל יתרון
// ביתיות) נגזר הפרש השערים הצפוי, ומסך השערים הצפוי בליגה נגזרות תוחלות
// השערים של שתי הקבוצות. מטריצת תוצאות פואסון עם תיקון דיקסון־קולס
// (שמעלה מעט תיקויים נמוכים כמו 0:0 ו־1:1) נותנת את כל ההסתברויות —
// 1X2, סיכוי כפול, מעל/מתחת, שתי הקבוצות יבקיעו ותוצאה מדויקת —
// כך שכל היחסים עקביים זה עם זה.
// כיול לדוגמה: שוויון כוחות בליגת העל ≈ 2.35 / 3.25 / 3.10,
// מכבי ת"א בבית מול קבוצת תחתית ≈ 1.30 / 5.10 / 13.00,
// ארסנל–ליברפול ≈ 2.15 / 3.50 / 3.25.
function matchOdds(homeStrength: number, awayStrength: number, competition: Competition) {
  const homeAdvantage = competition === "england" ? 2.2 : 2.6;
  const diff = homeStrength + homeAdvantage - awayStrength;
  const supremacy = clamp(diff * 0.078, -3.2, 3.2);
  const baseTotal = competition === "england" ? 2.72 : competition === "state-cup" ? 2.65 : 2.52;
  const baseline = competition === "england" ? 80 : 74;
  const total = clamp(
    baseTotal + ((homeStrength + awayStrength) / 2 - baseline) * 0.008 + Math.abs(supremacy) * 0.1,
    2.0,
    3.9,
  );
  const lambdaHome = clamp((total + supremacy) / 2, 0.32, 3.8);
  const lambdaAway = clamp((total - supremacy) / 2, 0.3, 3.6);
  const pmf = (k: number, l: number) => {
    let factorial = 1;
    for (let i = 2; i <= k; i++) factorial *= i;
    return (Math.exp(-l) * l ** k) / factorial;
  };
  const rho = -0.1;
  const tau = (h: number, a: number) => {
    if (h === 0 && a === 0) return 1 - lambdaHome * lambdaAway * rho;
    if (h === 0 && a === 1) return 1 + lambdaHome * rho;
    if (h === 1 && a === 0) return 1 + lambdaAway * rho;
    if (h === 1 && a === 1) return 1 - rho;
    return 1;
  };
  let pHome = 0;
  let pDraw = 0;
  let pAway = 0;
  let pOver15 = 0;
  let pOver25 = 0;
  let pOver35 = 0;
  let pBtts = 0;
  let sum = 0;
  const scoreProbs: { home: number; away: number; p: number }[] = [];
  for (let h = 0; h <= 10; h++) {
    for (let a = 0; a <= 10; a++) {
      const p = pmf(h, lambdaHome) * pmf(a, lambdaAway) * tau(h, a);
      sum += p;
      if (h > a) pHome += p;
      else if (h === a) pDraw += p;
      else pAway += p;
      if (h + a > 1) pOver15 += p;
      if (h + a > 2) pOver25 += p;
      if (h + a > 3) pOver35 += p;
      if (h > 0 && a > 0) pBtts += p;
      if (h <= 4 && a <= 4) scoreProbs.push({ home: h, away: a, p });
    }
  }
  const norm = (p: number) => p / sum;
  return {
    oddsHome: bookOdds(norm(pHome), 1.05),
    oddsDraw: bookOdds(norm(pDraw), 1.05),
    oddsAway: bookOdds(norm(pAway), 1.05),
    oddsOver: bookOdds(norm(pOver25), 1.03),
    oddsUnder: bookOdds(1 - norm(pOver25), 1.03),
    oddsBttsYes: bookOdds(norm(pBtts), 1.03),
    oddsBttsNo: bookOdds(1 - norm(pBtts), 1.03),
    oddsDc1x: bookOdds(norm(pHome + pDraw), 1.04),
    oddsDc12: bookOdds(norm(pHome + pAway), 1.04),
    oddsDcX2: bookOdds(norm(pDraw + pAway), 1.04),
    oddsOver15: bookOdds(norm(pOver15), 1.03),
    oddsUnder15: bookOdds(1 - norm(pOver15), 1.03),
    oddsOver35: bookOdds(norm(pOver35), 1.03),
    oddsUnder35: bookOdds(1 - norm(pOver35), 1.03),
    scoreOdds: scoreProbs.map((s) => ({
      home: s.home,
      away: s.away,
      odds: bookOdds(norm(s.p), 1.12, 90),
    })),
  };
}

function oddsForFixture(fixture: { homeEn: string; awayEn: string; competition: Competition }) {
  return matchOdds(
    teamInfo(fixture.homeEn, fixture.competition).strength,
    teamInfo(fixture.awayEn, fixture.competition).strength,
    fixture.competition,
  );
}

// היחסים הבסיסיים שנשמרים עם המשחק (התצוגה והשליחה מחשבות מחדש מהמודל,
// כך ששינוי כיול חל מיד גם על משחקים שכבר נשמרו).
function gameOdds(homeStrength: number, awayStrength: number, competition: Competition) {
  const o = matchOdds(homeStrength, awayStrength, competition);
  return {
    oddsHome: o.oddsHome,
    oddsDraw: o.oddsDraw,
    oddsAway: o.oddsAway,
    oddsOver: o.oddsOver,
    oddsUnder: o.oddsUnder,
    oddsBttsYes: o.oddsBttsYes,
    oddsBttsNo: o.oddsBttsNo,
  };
}

const extractedFixturesSchema = z.object({
  fixtures: z
    .array(
      z.object({
        home: z.string().min(2),
        away: z.string().min(2),
        kickoff_utc: z.string(),
      }),
    )
    .max(16),
});

async function searchSnippets(ctx: Ctx, query: string): Promise<string> {
  const search = (await ctx.tool.web_search(query, { language_code: "en" })) as unknown as {
    content?: { results?: { title: string; snippet: string | null }[] } | null;
  };
  return (search.content?.results ?? [])
    .map((r) => `${r.title}\n${r.snippet ?? ""}`)
    .join("\n---\n")
    .slice(0, 14000);
}

interface FetchedFixture {
  homeEn: string;
  awayEn: string;
  kickoffAt: Date;
}

async function fetchCompetitionFixtures(
  ctx: Ctx,
  competition: (typeof COMPETITIONS)[number],
): Promise<FetchedFixture[]> {
  const now = new Date();
  const when = now.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "Asia/Jerusalem" });
  const text = await searchSnippets(ctx, competition.query(when));
  if (!text.trim()) throw new Error("לא נמצאו משחקים");
  const today = now.toISOString().slice(0, 10);
  const extracted = await ctx.inference.complete(
    [
      `Extract upcoming football fixtures for ${competition.labelEn} from the search snippets below.`,
      `Today is ${today}. Only fixtures kicking off in the future, soonest first, at most 14.`,
      "kickoff_utc must be ISO 8601 in UTC. Convert time zones carefully: PST + 8h = UTC, Israel time - 2h = UTC, UK time in winter = UTC.",
      "Cross-check times across snippets when possible. If only a date is known, use 12:00 UTC on that date.",
      "Team names in English exactly as they appear. Do not invent fixtures that are not in the snippets.",
      "",
      text,
    ].join("\n"),
    { schema: extractedFixturesSchema, timeout_secs: 90 },
  );
  const seen = new Set<string>();
  const fixtures: FetchedFixture[] = [];
  for (const f of extracted.fixtures) {
    const kickoffAt = new Date(f.kickoff_utc);
    if (Number.isNaN(kickoffAt.getTime())) continue;
    if (kickoffAt.getTime() < now.getTime() - 2 * 3600_000) continue;
    if (kickoffAt.getTime() > now.getTime() + 45 * 24 * 3600_000) continue;
    if (normalizeTeam(f.home) === normalizeTeam(f.away)) continue;
    const key = `${normalizeTeam(f.home)}|${normalizeTeam(f.away)}|${kickoffAt.toISOString().slice(0, 10)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    fixtures.push({ homeEn: f.home.trim(), awayEn: f.away.trim(), kickoffAt });
  }
  fixtures.sort((a, b) => a.kickoffAt.getTime() - b.kickoffAt.getTime());
  if (fixtures.length === 0) throw new Error("לא נמצאו משחקים קרובים");
  return fixtures;
}

async function saveCompetitionFixtures(
  ctx: Ctx,
  competition: Competition,
  fetched: FetchedFixture[],
): Promise<void> {
  const db = ctx.db<typeof schema>();
  const now = new Date();
  const rows = fetched.map((f) => {
    const home = teamInfo(f.homeEn, competition);
    const away = teamInfo(f.awayEn, competition);
    return {
      fixtureKey: `${competition}|${normalizeTeam(f.homeEn)}|${normalizeTeam(f.awayEn)}|${f.kickoffAt.toISOString()}`,
      competition,
      homeEn: f.homeEn,
      awayEn: f.awayEn,
      homeHe: home.he,
      awayHe: away.he,
      kickoffAt: f.kickoffAt,
      ...gameOdds(home.strength, away.strength, competition),
      fetchedAt: now,
    };
  });
  const statements: BatchItem<"sqlite">[] = [
    db.delete(schema.fixtures).where(eq(schema.fixtures.competition, competition)),
    db.insert(schema.fixtures).values(rows),
  ];
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
}

const STANDINGS_COMPETITIONS: {
  id: "ligat-haal" | "england";
  labelEn: string;
  queries: string[];
}[] = [
  {
    id: "ligat-haal",
    labelEn: "Israel Ligat HaAl (Israeli Premier League)",
    queries: [
      "Israel Ligat HaAl standings table points played won drawn lost goals",
      "Ligat HaAl league table all teams positions points",
    ],
  },
  {
    id: "england",
    labelEn: "England Premier League",
    queries: [
      "England Premier League standings table points played won drawn lost goals",
      "Premier League table all 20 teams positions points",
    ],
  },
];

const extractedStandingsSchema = z.object({
  rows: z
    .array(
      z.object({
        position: z.number().int().min(1).max(30),
        team: z.string().min(2),
        played: z.number().int().min(0).max(60),
        won: z.number().int().min(0).max(60),
        drawn: z.number().int().min(0).max(60),
        lost: z.number().int().min(0).max(60),
        goals_for: z.number().int().min(0).max(200),
        goals_against: z.number().int().min(0).max(200),
        points: z.number().int().min(0).max(200),
      }),
    )
    .max(24),
});

interface FetchedStanding {
  position: number;
  teamEn: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

async function fetchStandings(
  ctx: Ctx,
  competition: (typeof STANDINGS_COMPETITIONS)[number],
): Promise<FetchedStanding[]> {
  const texts: string[] = [];
  for (const query of competition.queries) {
    texts.push(await searchSnippets(ctx, query));
  }
  const text = texts.join("\n=====\n").slice(0, 24000);
  if (!text.trim()) throw new Error("לא נמצאה טבלה");
  const extracted = await ctx.inference.complete(
    [
      `Extract the complete current league standings table for ${competition.labelEn} from the search snippets below.`,
      "Return EVERY team in the league, one row per team: position, team name in English exactly as it appears, played, won, drawn, lost, goals_for, goals_against, points.",
      "Combine rows from different snippets to complete the table; positions must run sequentially from 1 with no gaps when the snippets allow it.",
      "Only rows that are actually in the snippets. Do not invent teams or numbers. Points must equal 3*won + drawn; skip rows that contradict themselves.",
      "",
      text,
    ].join("\n"),
    { schema: extractedStandingsSchema, timeout_secs: 120 },
  );
  const seen = new Set<string>();
  const seenPositions = new Set<number>();
  const rows: FetchedStanding[] = [];
  for (const r of extracted.rows) {
    const key = normalizeTeam(r.team);
    if (seen.has(key) || seenPositions.has(r.position)) continue;
    if (r.won + r.drawn + r.lost !== r.played) continue;
    if (r.points !== 3 * r.won + r.drawn) continue;
    seenPositions.add(r.position);
    seen.add(key);
    rows.push({
      position: r.position,
      teamEn: r.team.trim(),
      played: r.played,
      won: r.won,
      drawn: r.drawn,
      lost: r.lost,
      goalsFor: r.goals_for,
      goalsAgainst: r.goals_against,
      points: r.points,
    });
  }
  rows.sort((a, b) => a.position - b.position);
  if (rows.length < 8) throw new Error("הטבלה שנמצאה חלקית מדי");
  return rows;
}

async function saveStandings(
  ctx: Ctx,
  competition: "ligat-haal" | "england",
  fetched: FetchedStanding[],
): Promise<void> {
  const db = ctx.db<typeof schema>();
  const now = new Date();
  const rows = fetched.map((r) => ({
    competition,
    position: r.position,
    teamEn: r.teamEn,
    teamHe: teamInfo(r.teamEn, competition).he,
    played: r.played,
    won: r.won,
    drawn: r.drawn,
    lost: r.lost,
    goalsFor: r.goalsFor,
    goalsAgainst: r.goalsAgainst,
    points: r.points,
    fetchedAt: now,
  }));
  const statements: BatchItem<"sqlite">[] = [
    db.delete(schema.standings).where(eq(schema.standings.competition, competition)),
    db.insert(schema.standings).values(rows),
  ];
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
}

async function ensureWallet(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.wallet).where(eq(schema.wallet.id, 1));
  const row = existing[0];
  if (row) return row;
  const [inserted] = await db
    .insert(schema.wallet)
    .values({ id: 1, balance: START_BALANCE, totalStaked: 0, totalWon: 0 })
    .returning();
  if (!inserted) throw new Error("שגיאה בפתיחת הארנק");
  return inserted;
}

// יחס מוגבר של היום: המשחק הקרוב ביותר, על הפייבוריט, בתוספת 25% ליחס.
// מחושב דטרמיניסטית מהמשחקים השמורים — גם בלוח וגם באימות השליחה.
type FixtureRow = typeof schema.fixtures.$inferSelect;

function computeBoost(rows: FixtureRow[]) {
  const now = Date.now();
  const upcoming = rows
    .filter((f) => f.kickoffAt.getTime() > now + 30 * 60_000)
    .sort((a, b) => a.kickoffAt.getTime() - b.kickoffAt.getTime());
  const fixture = upcoming[0];
  if (!fixture) return null;
  const model = oddsForFixture(fixture);
  const pick: "home" | "away" = model.oddsHome <= model.oddsAway ? "home" : "away";
  const baseOdds = pick === "home" ? model.oddsHome : model.oddsAway;
  return {
    fixtureId: fixture.id,
    competition: fixture.competition,
    homeHe: teamInfo(fixture.homeEn, fixture.competition).he,
    awayHe: teamInfo(fixture.awayEn, fixture.competition).he,
    kickoffAt: fixture.kickoffAt.toISOString(),
    pick,
    teamHe: teamInfo(pick === "home" ? fixture.homeEn : fixture.awayEn, fixture.competition).he,
    baseOdds,
    boostedOdds: round2(baseOdds * 1.25),
  };
}

// בונוס יומי: לפי יום בישראל, רצף ימים מעלה את הסכום.
function israelDayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function bonusAmount(streak: number): number {
  return Math.min(100 + Math.max(0, streak - 1) * 25, 300);
}

function bonusState(walletRow: typeof schema.wallet.$inferSelect) {
  const today = israelDayKey(new Date());
  const yesterday = israelDayKey(new Date(Date.now() - 24 * 3600_000));
  const lastDay = walletRow.lastBonusAt ? israelDayKey(walletRow.lastBonusAt) : null;
  const available = lastDay !== today;
  const nextStreak = lastDay === yesterday ? walletRow.bonusStreak + 1 : 1;
  return {
    available,
    streak: available ? nextStreak : walletRow.bonusStreak,
    amount: bonusAmount(available ? nextStreak : walletRow.bonusStreak + 1),
  };
}

const fixtureOut = z.object({
  id: z.number(),
  competition: z.enum(["ligat-haal", "state-cup", "england"]),
  homeHe: z.string(),
  awayHe: z.string(),
  homeEn: z.string(),
  awayEn: z.string(),
  kickoffAt: z.string(),
  oddsHome: z.number(),
  oddsDraw: z.number(),
  oddsAway: z.number(),
  oddsOver: z.number(),
  oddsUnder: z.number(),
  oddsBttsYes: z.number(),
  oddsBttsNo: z.number(),
  oddsDc1x: z.number(),
  oddsDc12: z.number(),
  oddsDcX2: z.number(),
  oddsOver15: z.number(),
  oddsUnder15: z.number(),
  oddsOver35: z.number(),
  oddsUnder35: z.number(),
  scoreOdds: z.array(z.object({ home: z.number(), away: z.number(), odds: z.number() })),
});

const standingOut = z.object({
  competition: z.enum(["ligat-haal", "england"]),
  position: z.number(),
  teamHe: z.string(),
  teamEn: z.string(),
  played: z.number(),
  won: z.number(),
  drawn: z.number(),
  lost: z.number(),
  goalsFor: z.number(),
  goalsAgainst: z.number(),
  points: z.number(),
});

const slipOut = z.object({
  id: z.number(),
  stake: z.number(),
  totalOdds: z.number(),
  potential: z.number(),
  status: z.enum(["pending", "won", "lost", "cashed"]),
  createdAt: z.string(),
  picks: z.array(
    z.object({
      id: z.number(),
      competition: z.string(),
      homeHe: z.string(),
      awayHe: z.string(),
      kickoffAt: z.string(),
      pickLabel: z.string(),
      odds: z.number(),
      result: z.enum(["pending", "won", "lost"]),
      score: z.string().nullable(),
    }),
  ),
});

export const Actions = {
  getBoard: defineAction({
    description: "מחזיר את המשחקים הקרובים עם יחסי משחק, יתרת המטבעות והטפסים של המשתמש.",
    request: z.object({}),
    response: z.object({
      fixtures: z.array(fixtureOut),
      wallet: z.object({ balance: z.number(), totalStaked: z.number(), totalWon: z.number() }),
      slips: z.array(slipOut),
      status: refreshStatusSchema,
      boost: z
        .object({
          fixtureId: z.number(),
          competition: z.enum(["ligat-haal", "state-cup", "england"]),
          homeHe: z.string(),
          awayHe: z.string(),
          kickoffAt: z.string(),
          pick: z.enum(["home", "away"]),
          teamHe: z.string(),
          baseOdds: z.number(),
          boostedOdds: z.number(),
        })
        .nullable(),
      bonus: z.object({ available: z.boolean(), streak: z.number(), amount: z.number() }),
      standings: z.array(standingOut),
      standingsStatus: refreshStatusSchema,
      spin: z.object({ available: z.boolean(), segments: z.array(z.number()) }),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const walletRow = await ensureWallet(ctx);
      const cutoff = new Date(Date.now() - 3 * 3600_000);
      const fixtureRows = await db
        .select()
        .from(schema.fixtures)
        .orderBy(asc(schema.fixtures.kickoffAt));
      const slipRows = await db
        .select()
        .from(schema.slips)
        .orderBy(desc(schema.slips.id))
        .limit(50);
      const pickRows = slipRows.length
        ? await db
            .select()
            .from(schema.slipPicks)
            .where(inArray(schema.slipPicks.slipId, slipRows.map((s) => s.id)))
            .orderBy(asc(schema.slipPicks.kickoffAt))
        : [];
      const standingRows = await db
        .select()
        .from(schema.standings)
        .orderBy(asc(schema.standings.competition), asc(schema.standings.position));
      const today = israelDayKey(new Date());
      const lastSpinDay = walletRow.lastSpinAt ? israelDayKey(walletRow.lastSpinAt) : null;
      return {
        fixtures: fixtureRows
          .filter((f) => f.kickoffAt.getTime() >= cutoff.getTime())
          .map((f) => {
            const o = oddsForFixture(f);
            return {
              id: f.id,
              competition: f.competition,
              homeHe: teamInfo(f.homeEn, f.competition).he,
              awayHe: teamInfo(f.awayEn, f.competition).he,
              homeEn: f.homeEn,
              awayEn: f.awayEn,
              kickoffAt: f.kickoffAt.toISOString(),
              oddsHome: o.oddsHome,
              oddsDraw: o.oddsDraw,
              oddsAway: o.oddsAway,
              oddsOver: o.oddsOver,
              oddsUnder: o.oddsUnder,
              oddsBttsYes: o.oddsBttsYes,
              oddsBttsNo: o.oddsBttsNo,
              oddsDc1x: o.oddsDc1x,
              oddsDc12: o.oddsDc12,
              oddsDcX2: o.oddsDcX2,
              oddsOver15: o.oddsOver15,
              oddsUnder15: o.oddsUnder15,
              oddsOver35: o.oddsOver35,
              oddsUnder35: o.oddsUnder35,
              scoreOdds: o.scoreOdds,
            };
          }),
        wallet: {
          balance: walletRow.balance,
          totalStaked: walletRow.totalStaked,
          totalWon: walletRow.totalWon,
        },
        slips: slipRows.map((s) => ({
          id: s.id,
          stake: s.stake,
          totalOdds: s.totalOdds,
          potential: s.potential,
          status: s.status,
          createdAt: s.createdAt.toISOString(),
          picks: pickRows
            .filter((p) => p.slipId === s.id)
            .map((p) => ({
              id: p.id,
              competition: p.competition,
              homeHe: p.homeHe,
              awayHe: p.awayHe,
              kickoffAt: p.kickoffAt.toISOString(),
              pickLabel: p.pickLabel,
              odds: p.odds,
              result: p.result,
              score: p.score,
            })),
        })),
        status: await refreshStatus(ctx, FIXTURES_REFRESH),
        boost: computeBoost(fixtureRows),
        bonus: bonusState(walletRow),
        standings: standingRows.map((s) => ({
          competition: s.competition,
          position: s.position,
          teamHe: s.teamHe,
          teamEn: s.teamEn,
          played: s.played,
          won: s.won,
          drawn: s.drawn,
          lost: s.lost,
          goalsFor: s.goalsFor,
          goalsAgainst: s.goalsAgainst,
          points: s.points,
        })),
        standingsStatus: await refreshStatus(ctx, STANDINGS_REFRESH),
        spin: { available: lastSpinDay !== today, segments: WHEEL_SEGMENTS },
      };
    },
  }),

  refreshFixtures: defineAction({
    description: "מרענן את רשימת המשחקים הקרובים מליגת העל, גביע המדינה והפרמייר ליג.",
    request: z.object({}),
    response: z.object({ status: refreshStatusSchema, fixtureCount: z.number() }),
    async handler(ctx) {
      const status = await refreshEach(ctx, FIXTURES_REFRESH, {
        items: COMPETITIONS,
        itemKey: (c) => c.id,
        label: "משחקים",
        timeoutMs: 240_000,
        fetch: (competition) => fetchCompetitionFixtures(ctx, competition),
        save: (competition, fixtures) => saveCompetitionFixtures(ctx, competition.id, fixtures),
      });
      const rows = await ctx.db<typeof schema>().select().from(schema.fixtures);
      ctx.invalidateQueries();
      return { status, fixtureCount: rows.length };
    },
  }),

  submitSlip: defineAction({
    description: "שולח טופס ניחושים במטבעות וירטואליים ומנכה את הסכום מהיתרה.",
    request: z.object({
      stake: z.number().int().min(5).max(100000),
      picks: z
        .array(
          z.object({
            fixtureId: z.number().int().positive(),
            market: z.enum([
              "1x2",
              "over-under",
              "btts",
              "exact-score",
              "boost",
              "double-chance",
              "over-under-15",
              "over-under-35",
            ]),
            pick: z.string().regex(/^(home|draw|away|over|under|yes|no|1x|12|x2|[0-4]-[0-4])$/),
          }),
        )
        .min(1)
        .max(12),
    }),
    response: z.object({
      slipId: z.number(),
      totalOdds: z.number(),
      potential: z.number(),
      balance: z.number(),
      comboBonusPct: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const walletRow = await ensureWallet(ctx);
      if (args.stake > walletRow.balance) {
        throw new Error("אין מספיק מטבעות ביתרה");
      }
      const ids = [...new Set(args.picks.map((p) => p.fixtureId))];
      if (ids.length !== args.picks.length) {
        throw new Error("אפשר לבחור רק ניחוש אחד מכל משחק");
      }
      const fixtureRows = await db
        .select()
        .from(schema.fixtures)
        .where(inArray(schema.fixtures.id, ids));
      const byId = new Map(fixtureRows.map((f) => [f.id, f]));
      const allFixtures = await db.select().from(schema.fixtures);
      const boost = computeBoost(allFixtures);
      const now = Date.now();
      const pickRows = args.picks.map((p) => {
        const fixture = byId.get(p.fixtureId);
        if (!fixture) throw new Error("אחד המשחקים כבר לא זמין, רענן את הרשימה");
        if (fixture.kickoffAt.getTime() <= now) {
          throw new Error(`המשחק ${fixture.homeHe} נגד ${fixture.awayHe} כבר התחיל`);
        }
        const extra = oddsForFixture(fixture);
        const lineLabel =
          p.market === "over-under-15" ? "1.5" : p.market === "over-under-35" ? "3.5" : "2.5";
        const oddsByPick: Record<string, { odds: number; label: string }> = {
          home: { odds: extra.oddsHome, label: `1 · ${fixture.homeHe}` },
          draw: { odds: extra.oddsDraw, label: "X · תיקו" },
          away: { odds: extra.oddsAway, label: `2 · ${fixture.awayHe}` },
          over: {
            odds:
              p.market === "over-under-15"
                ? extra.oddsOver15
                : p.market === "over-under-35"
                  ? extra.oddsOver35
                  : extra.oddsOver,
            label: `מעל ${lineLabel} שערים`,
          },
          under: {
            odds:
              p.market === "over-under-15"
                ? extra.oddsUnder15
                : p.market === "over-under-35"
                  ? extra.oddsUnder35
                  : extra.oddsUnder,
            label: `מתחת ${lineLabel} שערים`,
          },
          yes: { odds: extra.oddsBttsYes, label: "שתי הקבוצות יבקיעו" },
          no: { odds: extra.oddsBttsNo, label: "לא שתי הקבוצות יבקיעו" },
          "1x": { odds: extra.oddsDc1x, label: `סיכוי כפול 1X · ${fixture.homeHe} או תיקו` },
          "12": { odds: extra.oddsDc12, label: "סיכוי כפול 12 · בלי תיקו" },
          x2: { odds: extra.oddsDcX2, label: `סיכוי כפול X2 · תיקו או ${fixture.awayHe}` },
        };
        const validForMarket: Record<string, string[]> = {
          "1x2": ["home", "draw", "away"],
          "over-under": ["over", "under"],
          "over-under-15": ["over", "under"],
          "over-under-35": ["over", "under"],
          btts: ["yes", "no"],
          "double-chance": ["1x", "12", "x2"],
        };
        let chosen = oddsByPick[p.pick];
        if (p.market === "boost") {
          if (!boost || boost.fixtureId !== fixture.id || boost.pick !== p.pick) {
            throw new Error("היחס המוגבר התחלף, רענן את הלוח ונסה שוב");
          }
          chosen = { odds: boost.boostedOdds, label: `יחס מוגבר · ${boost.teamHe} מנצחת` };
        } else if (p.market === "exact-score") {
          const match = /^([0-4])-([0-4])$/.exec(p.pick);
          if (!match) throw new Error("בחירה לא תקינה");
          const homeGoals = Number(match[1]);
          const awayGoals = Number(match[2]);
          const entry = extra.scoreOdds.find((s) => s.home === homeGoals && s.away === awayGoals);
          if (!entry) throw new Error("בחירה לא תקינה");
          chosen = { odds: entry.odds, label: `תוצאה מדויקת ${homeGoals}:${awayGoals}` };
        } else if (!(validForMarket[p.market] ?? []).includes(p.pick)) {
          throw new Error("בחירה לא תקינה");
        }
        if (!chosen) throw new Error("בחירה לא תקינה");
        return {
          competition: fixture.competition,
          homeHe: fixture.homeHe,
          awayHe: fixture.awayHe,
          homeEn: fixture.homeEn,
          awayEn: fixture.awayEn,
          kickoffAt: fixture.kickoffAt,
          market: p.market,
          pick: p.pick,
          pickLabel: chosen.label,
          odds: chosen.odds,
        };
      });
      const totalOdds = round2(pickRows.reduce((acc, p) => acc * p.odds, 1));
      const bonusPct = comboBonusPct(pickRows.length);
      const potential = Math.floor(args.stake * totalOdds * (1 + bonusPct / 100));
      const [slip] = await db
        .insert(schema.slips)
        .values({ stake: args.stake, totalOdds, potential, status: "pending" })
        .returning();
      if (!slip) throw new Error("שליחת הטופס נכשלה");
      const newBalance = walletRow.balance - args.stake;
      await db.batch([
        db.insert(schema.slipPicks).values(pickRows.map((p) => ({ ...p, slipId: slip.id }))),
        db
          .update(schema.wallet)
          .set({ balance: newBalance, totalStaked: walletRow.totalStaked + args.stake })
          .where(eq(schema.wallet.id, 1)),
      ]);
      ctx.invalidateQueries();
      return { slipId: slip.id, totalOdds, potential, balance: newBalance, comboBonusPct: bonusPct };
    },
  }),

  checkResults: defineAction({
    description: "בודק תוצאות סופיות של משחקים בטפסים פתוחים ומזכה מטבעות על טפסים שזכו.",
    request: z.object({}),
    response: z.object({
      checked: z.number(),
      settledSlips: z.number(),
      wonCoins: z.number(),
      message: z.string(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await ensureWallet(ctx);
      const pendingPicks = await db
        .select()
        .from(schema.slipPicks)
        .where(eq(schema.slipPicks.result, "pending"))
        .orderBy(asc(schema.slipPicks.kickoffAt));
      const due = pendingPicks
        .filter((p) => p.kickoffAt.getTime() < Date.now() - 2.5 * 3600_000)
        .slice(0, 8);
      if (due.length === 0) {
        return {
          checked: 0,
          settledSlips: 0,
          wonCoins: 0,
          message: "אין עדיין משחקים שהסתיימו בטפסים הפתוחים",
        };
      }
      const scoreSchema = z.object({
        finished: z.boolean(),
        home_goals: z.number().int().min(0).max(20).nullable(),
        away_goals: z.number().int().min(0).max(20).nullable(),
      });
      let checked = 0;
      for (const pick of due) {
        const dateStr = pick.kickoffAt.toISOString().slice(0, 10);
        try {
          const text = await searchSnippets(
            ctx,
            `${pick.homeEn} vs ${pick.awayEn} ${dateStr} final score result`,
          );
          const score = await ctx.inference.complete(
            [
              `What was the final score of the football match ${pick.homeEn} (home) vs ${pick.awayEn} (away) played on ${dateStr}?`,
              "Use only the snippets below. If the match has not finished or the score is not clearly stated, set finished=false and goals to null. Never guess a score.",
              "",
              text,
            ].join("\n"),
            { schema: scoreSchema, timeout_secs: 60 },
          );
          checked += 1;
          if (!score.finished || score.home_goals === null || score.away_goals === null) continue;
          const hg = score.home_goals;
          const ag = score.away_goals;
          const line =
            pick.market === "over-under-15" ? 1.5 : pick.market === "over-under-35" ? 3.5 : 2.5;
          const won =
            pick.market === "exact-score"
              ? pick.pick === `${hg}-${ag}`
              : pick.market === "1x2" || pick.market === "boost"
                ? (pick.pick === "home" && hg > ag) ||
                  (pick.pick === "draw" && hg === ag) ||
                  (pick.pick === "away" && ag > hg)
                : pick.market === "double-chance"
                  ? pick.pick === "1x"
                    ? hg >= ag
                    : pick.pick === "12"
                      ? hg !== ag
                      : ag >= hg
                  : pick.market === "over-under" ||
                      pick.market === "over-under-15" ||
                      pick.market === "over-under-35"
                    ? pick.pick === "over"
                      ? hg + ag > line
                      : hg + ag < line
                    : pick.pick === "yes"
                      ? hg > 0 && ag > 0
                      : hg === 0 || ag === 0;
          await db
            .update(schema.slipPicks)
            .set({ result: won ? "won" : "lost", score: `${hg}:${ag}` })
            .where(eq(schema.slipPicks.id, pick.id));
        } catch {
          // תוצאה שלא נמצאה נשארת פתוחה לבדיקה הבאה
        }
      }
      // סגירת טפסים שהוכרעו
      const openSlips = await db
        .select()
        .from(schema.slips)
        .where(eq(schema.slips.status, "pending"));
      let settledSlips = 0;
      let wonCoins = 0;
      for (const slip of openSlips) {
        const picks = await db
          .select()
          .from(schema.slipPicks)
          .where(eq(schema.slipPicks.slipId, slip.id));
        if (picks.length === 0) continue;
        const anyLost = picks.some((p) => p.result === "lost");
        const allWon = picks.every((p) => p.result === "won");
        if (!anyLost && !allWon) continue;
        const status = allWon ? "won" : "lost";
        await db
          .update(schema.slips)
          .set({ status, settledAt: new Date() })
          .where(eq(schema.slips.id, slip.id));
        settledSlips += 1;
        if (status === "won") {
          const walletRow = await ensureWallet(ctx);
          await db
            .update(schema.wallet)
            .set({
              balance: walletRow.balance + slip.potential,
              totalWon: walletRow.totalWon + slip.potential,
            })
            .where(eq(schema.wallet.id, 1));
          wonCoins += slip.potential;
        }
      }
      ctx.invalidateQueries();
      return {
        checked,
        settledSlips,
        wonCoins,
        message:
          wonCoins > 0
            ? `זכית ב־${wonCoins.toLocaleString("he-IL")} מטבעות!`
            : settledSlips > 0
              ? "הטפסים נסגרו לפי התוצאות"
              : "עדיין אין תוצאות סופיות למשחקים האלה",
      };
    },
  }),

  claimDailyBonus: defineAction({
    description: "אוסף את הבונוס היומי במטבעות וירטואליים, עם רצף ימים שמעלה את הסכום.",
    request: z.object({}),
    response: z.object({ amount: z.number(), streak: z.number(), balance: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const walletRow = await ensureWallet(ctx);
      const state = bonusState(walletRow);
      if (!state.available) throw new Error("הבונוס של היום כבר נאסף, חזור מחר");
      const balance = walletRow.balance + state.amount;
      await db
        .update(schema.wallet)
        .set({ balance, lastBonusAt: new Date(), bonusStreak: state.streak })
        .where(eq(schema.wallet.id, 1));
      ctx.invalidateQueries();
      return { amount: state.amount, streak: state.streak, balance };
    },
  }),

  cashOutSlip: defineAction({
    description: "סוגר טופס פתוח לפני סיום המשחקים ומחזיר חלק מהזכייה האפשרית ליתרה.",
    request: z.object({ slipId: z.number().int().positive() }),
    response: z.object({ refund: z.number(), balance: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const walletRow = await ensureWallet(ctx);
      const slipRows = await db
        .select()
        .from(schema.slips)
        .where(eq(schema.slips.id, args.slipId));
      const slip = slipRows[0];
      if (!slip) throw new Error("הטופס לא נמצא");
      if (slip.status !== "pending") throw new Error("הטופס כבר נסגר");
      const picks = await db
        .select()
        .from(schema.slipPicks)
        .where(eq(schema.slipPicks.slipId, slip.id));
      if (picks.length === 0) throw new Error("הטופס ריק");
      const now = Date.now();
      if (picks.some((p) => p.result === "lost")) throw new Error("אחד הניחושים כבר נפל");
      if (picks.some((p) => p.result === "pending" && p.kickoffAt.getTime() <= now)) {
        throw new Error("אחד המשחקים כבר התחיל, אי אפשר לסגור עכשיו");
      }
      // שווי הוגן: זכייה אפשרית כפול הסיכוי המשתמע של הניחושים שעוד פתוחים,
      // פחות עמלת סגירה של 10%.
      const remainingProb = picks
        .filter((p) => p.result === "pending")
        .reduce((acc, p) => acc / p.odds, 1);
      const refund = Math.max(1, Math.floor(slip.potential * remainingProb * 0.9));
      const balance = walletRow.balance + refund;
      await db.batch([
        db
          .update(schema.slips)
          .set({ status: "cashed", settledAt: new Date() })
          .where(eq(schema.slips.id, slip.id)),
        db
          .update(schema.wallet)
          .set({ balance, totalWon: walletRow.totalWon + refund })
          .where(eq(schema.wallet.id, 1)),
      ]);
      ctx.invalidateQueries();
      return { refund, balance };
    },
  }),

  spinWheel: defineAction({
    description: "מסובב את גלגל המזל היומי ומזכה מטבעות וירטואליים, פעם ביום.",
    request: z.object({}),
    response: z.object({
      amount: z.number(),
      segmentIndex: z.number(),
      segments: z.array(z.number()),
      balance: z.number(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const walletRow = await ensureWallet(ctx);
      const today = israelDayKey(new Date());
      const lastDay = walletRow.lastSpinAt ? israelDayKey(walletRow.lastSpinAt) : null;
      if (lastDay === today) throw new Error("כבר סובבת היום, הגלגל חוזר מחר");
      const totalWeight = WHEEL_WEIGHTS.reduce((a, b) => a + b, 0);
      let roll = Math.random() * totalWeight;
      let segmentIndex = 0;
      for (let i = 0; i < WHEEL_WEIGHTS.length; i++) {
        roll -= WHEEL_WEIGHTS[i] ?? 0;
        if (roll <= 0) {
          segmentIndex = i;
          break;
        }
        segmentIndex = i;
      }
      const amount = WHEEL_SEGMENTS[segmentIndex] ?? 10;
      const balance = walletRow.balance + amount;
      await db
        .update(schema.wallet)
        .set({ balance, lastSpinAt: new Date() })
        .where(eq(schema.wallet.id, 1));
      ctx.invalidateQueries();
      return { amount, segmentIndex, segments: WHEEL_SEGMENTS, balance };
    },
  }),

  refreshStandings: defineAction({
    description: "מרענן את טבלאות ליגת העל והפרמייר ליג מהרשת.",
    request: z.object({}),
    response: z.object({ status: refreshStatusSchema, rowCount: z.number() }),
    async handler(ctx) {
      const status = await refreshEach(ctx, STANDINGS_REFRESH, {
        items: STANDINGS_COMPETITIONS,
        itemKey: (c) => c.id,
        label: "טבלאות",
        timeoutMs: 240_000,
        fetch: (competition) => fetchStandings(ctx, competition),
        save: (competition, rows) => saveStandings(ctx, competition.id, rows),
      });
      const rows = await ctx.db<typeof schema>().select().from(schema.standings);
      ctx.invalidateQueries();
      return { status, rowCount: rows.length };
    },
  }),

  refillCoins: defineAction({
    description: "ממלא את יתרת המטבעות הווירטואליים כשהיא נמוכה.",
    request: z.object({}),
    response: z.object({ balance: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const walletRow = await ensureWallet(ctx);
      if (walletRow.balance >= 50) {
        throw new Error("היתרה עדיין מספיקה, אין צורך במילוי");
      }
      await db
        .update(schema.wallet)
        .set({ balance: START_BALANCE })
        .where(eq(schema.wallet.id, 1));
      ctx.invalidateQueries();
      return { balance: START_BALANCE };
    },
  }),
} satisfies ActionsModule;
