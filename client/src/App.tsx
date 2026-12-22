import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import {
  ArrowUpDown,
  Award,
  BadgeCheck,
  BarChart3,
  Bomb,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  Copy,
  Crown,
  Dices,
  Flame,
  Gift,
  Globe2,
  ListOrdered,
  Medal,
  RefreshCw,
  Rocket,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Swords,
  Target,
  Ticket,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  Volume2,
  VolumeX,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import stadiumImg from "./assets/stadium.webp";
import trophyImg from "./assets/trophy.webp";

type Board = ApiResponse<typeof api, "getBoard">;
type Fixture = Board["fixtures"][number];
type Slip = Board["slips"][number];
type Competition = Fixture["competition"];
type Market =
  | "1x2"
  | "over-under"
  | "btts"
  | "exact-score"
  | "boost"
  | "double-chance"
  | "over-under-15"
  | "over-under-35";
type Tab = Competition | "standings" | "my-slips";
type Standing = Board["standings"][number];
type DateFilter = "all" | "today" | "tomorrow" | "3days";
type SortMode = "time" | "odds";

interface Selection {
  fixtureId: number;
  market: Market;
  pick: string;
  odds: number;
  label: string;
  homeHe: string;
  awayHe: string;
  kickoffAt: string;
}

const TABS: { id: Tab; label: string; short: string; icon: typeof Trophy }[] = [
  { id: "ligat-haal", label: "ליגת העל", short: "ליגת העל", icon: Trophy },
  { id: "state-cup", label: "גביע המדינה", short: "גביע", icon: Crown },
  { id: "england", label: "פרמייר ליג", short: "פרמייר", icon: Globe2 },
  { id: "standings", label: "טבלה", short: "טבלה", icon: ListOrdered },
  { id: "my-slips", label: "הטפסים שלי", short: "הטפסים", icon: Ticket },
];

// בונוס טופס משולב — חייב להתאים לשרת
function comboBonusPct(pickCount: number): number {
  if (pickCount >= 6) return 20;
  if (pickCount >= 4) return 10;
  return 0;
}

// צליל "פופ" קטן בבחירת ניחוש (WebAudio, בלי קבצים)
let audioCtx: AudioContext | null = null;
function popSound(high = false) {
  try {
    audioCtx ??= new AudioContext();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(high ? 880 : 620, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(high ? 1320 : 920, audioCtx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.14);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.15);
  } catch {
    /* ignore */
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const COMP_LABEL: Record<string, string> = {
  "ligat-haal": "ליגת העל",
  "state-cup": "גביע המדינה",
  england: "פרמייר ליג",
};

const fmtCoins = (n: number) => n.toLocaleString("he-IL");
const fmtOdds = (n: number) => n.toFixed(2);

function dayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function dayLabel(iso: string): string {
  const key = dayKey(iso);
  const today = dayKey(new Date().toISOString());
  const tomorrow = dayKey(new Date(Date.now() + 24 * 3600_000).toISOString());
  const base = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    weekday: "long",
    day: "numeric",
    month: "numeric",
  }).format(new Date(iso));
  if (key === today) return `היום · ${base}`;
  if (key === tomorrow) return `מחר · ${base}`;
  return base;
}

function timeLabel(iso: string): string {
  return new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function countdownLabel(iso: string, now: number): string {
  const diff = new Date(iso).getTime() - now;
  if (diff <= 0) return "המשחק התחיל";
  const mins = Math.floor(diff / 60_000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const restMins = mins % 60;
  if (days > 0) return `בעוד ${days} ${days === 1 ? "יום" : "ימים"} ו־${hours} שעות`;
  if (hours > 0) return `בעוד ${hours} שעות ו־${restMins} דקות`;
  return `בעוד ${restMins} דקות`;
}

// באדג' קבוצה: ראשי תיבות בצבע קבוע לפי שם (לא סמל רשמי)
const BADGE_COLORS = [
  "#1d4ed8", "#dc2626", "#149a44", "#7c3aed", "#ea580c",
  "#0891b2", "#be185d", "#0f766e", "#b45309", "#334155",
];
const NAME_PREFIXES = new Set(["הפועל", "מכבי", "בני", "עירוני", "מ.ס.", 'בית"ר', "הפועל־"]);

function badgeText(name: string): string {
  const words = name.replace(/['׳]/g, "").split(/\s+/).filter(Boolean);
  const first = words[0] ?? name;
  if (words.length >= 3 && NAME_PREFIXES.has(first)) {
    return `${words[1]?.[0] ?? ""}"${words[2]?.[0] ?? ""}`;
  }
  if (words.length === 2 && NAME_PREFIXES.has(first)) {
    return (words[1] ?? "").slice(0, 2);
  }
  if (words.length >= 2) return `${words[0]?.[0] ?? ""}"${words[1]?.[0] ?? ""}`;
  return first.slice(0, 2);
}

function badgeColor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return BADGE_COLORS[hash % BADGE_COLORS.length] ?? "#1d4ed8";
}

function TeamBadge({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const dims =
    size === "lg"
      ? "h-16 w-16 text-xl rounded-2xl"
      : size === "sm"
        ? "h-8 w-8 text-[11px] rounded-lg"
        : "h-11 w-11 text-sm rounded-xl";
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center font-black text-white shadow-md ring-2 ring-white/40 ${dims}`}
      style={{ background: `linear-gradient(145deg, ${badgeColor(name)}, ${badgeColor(name)}bb)` }}
    >
      {badgeText(name)}
    </span>
  );
}

// רמות שחקן לפי פעילות וזכיות
const LEVELS = [
  { name: "טירון", min: 0 },
  { name: "חובבן", min: 3 },
  { name: "מקצוען", min: 8 },
  { name: "כוכב", min: 15 },
  { name: "אגדה", min: 30 },
];

function levelInfo(slips: Slip[], totalWon: number) {
  const score = slips.length + slips.filter((s) => s.status === "won").length * 2 + Math.floor(totalWon / 1000);
  let idx = 0;
  LEVELS.forEach((l, i) => {
    if (score >= l.min) idx = i;
  });
  const current = LEVELS[idx] ?? LEVELS[0]!;
  const next = LEVELS[idx + 1];
  const progress = next ? Math.min(100, ((score - current.min) / (next.min - current.min)) * 100) : 100;
  return { name: current.name, score, next: next?.name, progress };
}

function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem("boss-favorites");
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

export function App() {
  const queryClient = useQueryClient();
  const board = useQuery({ queryKey: ["board"], queryFn: () => api.getBoard({}) });
  const [tab, setTab] = useState<Tab>("ligat-haal");
  const [selections, setSelections] = useState<Map<number, Selection>>(new Map());
  const [stake, setStake] = useState(20);
  const [slipOpen, setSlipOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [receipt, setReceipt] = useState<{
    slipId: number;
    potential: number;
    totalOdds: number;
    comboBonusPct: number;
    lines: string[];
    stake: number;
  } | null>(null);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem("boss-sound") !== "off";
    } catch {
      return true;
    }
  });
  const [now, setNow] = useState(() => Date.now());
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("time");
  const [favOnly, setFavOnly] = useState(false);
  const [favorites, setFavorites] = useState<Set<string>>(loadFavorites);
  const [promoIdx, setPromoIdx] = useState(0);
  const autoRefreshTried = useRef(false);
  const standingsTried = useRef(false);
  const draftRestored = useRef(false);

  useEffect(() => {
    document.title = "להמר, לא בכסף — טופס ניחושי כדורגל במטבעות וירטואליים";
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["board"] });

  const refresh = useMutation({
    mutationFn: () => api.refreshFixtures({}),
    onSuccess: (res) => {
      setNotice(
        res.status.error
          ? "הרענון לא הצליח, מציג את המשחקים האחרונים שנשמרו"
          : `עודכנו ${res.fixtureCount} משחקים`,
      );
    },
    onError: () => setNotice("הרענון לא הצליח, נסה שוב עוד רגע"),
    onSettled: invalidate,
  });

  const submit = useMutation({
    mutationFn: () =>
      api.submitSlip({
        stake,
        picks: [...selections.values()].map((s) => ({
          fixtureId: s.fixtureId,
          market: s.market,
          pick: s.pick,
        })),
      }),
    onSuccess: (res) => {
      setReceipt({
        ...res,
        stake,
        lines: [...selections.values()].map(
          (s) => `${s.homeHe} נגד ${s.awayHe} — ${s.label} (${fmtOdds(s.odds)})`,
        ),
      });
      if (soundOn) popSound(true);
      setSelections(new Map());
      setSlipOpen(false);
      setNotice("");
      try {
        localStorage.removeItem("boss-slip-draft");
      } catch {
        /* ignore */
      }
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "שליחת הטופס נכשלה"),
    onSettled: invalidate,
  });

  const checkResults = useMutation({
    mutationFn: () => api.checkResults({}),
    onSuccess: (res) => setNotice(res.message),
    onError: () => setNotice("בדיקת התוצאות נכשלה, נסה שוב"),
    onSettled: invalidate,
  });

  const refill = useMutation({
    mutationFn: () => api.refillCoins({}),
    onSuccess: () => setNotice("היתרה מולאה ל־1,000 מטבעות"),
    onError: (e) => setNotice(e instanceof Error ? e.message : "המילוי נכשל"),
    onSettled: invalidate,
  });

  const claimBonus = useMutation({
    mutationFn: () => api.claimDailyBonus({}),
    onSuccess: (res) =>
      setNotice(`בונוס יומי נאסף: +${fmtCoins(res.amount)} מטבעות (רצף ${res.streak} ${res.streak === 1 ? "יום" : "ימים"})`),
    onError: (e) => setNotice(e instanceof Error ? e.message : "איסוף הבונוס נכשל"),
    onSettled: invalidate,
  });

  const refreshStandings = useMutation({
    mutationFn: () => api.refreshStandings({}),
    onSuccess: (res) =>
      setNotice(
        res.status.error
          ? "רענון הטבלאות לא הצליח, מציג את האחרונות שנשמרו"
          : "הטבלאות עודכנו",
      ),
    onError: () => setNotice("רענון הטבלאות לא הצליח, נסה שוב עוד רגע"),
    onSettled: invalidate,
  });

  const cashOut = useMutation({
    mutationFn: (slipId: number) => api.cashOutSlip({ slipId }),
    onSuccess: (res) => setNotice(`הטופס נסגר בקאש־אאוט: +${fmtCoins(res.refund)} מטבעות ליתרה`),
    onError: (e) => setNotice(e instanceof Error ? e.message : "הקאש־אאוט נכשל"),
    onSettled: invalidate,
  });

  const data = board.data;
  const fixtures = useMemo(() => data?.fixtures ?? [], [data]);
  const slips = useMemo(() => data?.slips ?? [], [data]);
  const balance = data?.wallet.balance ?? 0;

  // טעינה ראשונה בלי משחקים, או נתונים ישנים מ־12 שעות: רענון אוטומטי אחד.
  useEffect(() => {
    if (!data || autoRefreshTried.current) return;
    const asOf = data.status.asOf ? new Date(data.status.asOf).getTime() : 0;
    if (fixtures.length === 0 || Date.now() - asOf > 12 * 3600_000) {
      autoRefreshTried.current = true;
      refresh.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // טבלאות: טעינה ראשונה כשפותחים את לשונית הטבלה
  useEffect(() => {
    if (tab !== "standings" || !data || standingsTried.current) return;
    if (data.standings.length === 0) {
      standingsTried.current = true;
      refreshStandings.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, data]);

  // שחזור טיוטת טופס שנשמרה במכשיר
  useEffect(() => {
    if (!data || draftRestored.current || fixtures.length === 0) return;
    draftRestored.current = true;
    try {
      const raw = localStorage.getItem("boss-slip-draft");
      if (!raw) return;
      const draft = JSON.parse(raw) as { stake?: number; selections?: Selection[] };
      const valid = (draft.selections ?? []).filter((s) =>
        fixtures.some((f) => f.id === s.fixtureId && new Date(f.kickoffAt).getTime() > Date.now()),
      );
      if (valid.length > 0) {
        setSelections(new Map(valid.map((s) => [s.fixtureId, s])));
        if (draft.stake && draft.stake >= 5) setStake(draft.stake);
        setNotice("שחזרתי את הטופס שהתחלת למלא");
      }
    } catch {
      /* ignore */
    }
  }, [data, fixtures]);

  useEffect(() => {
    if (!draftRestored.current) return;
    try {
      localStorage.setItem(
        "boss-slip-draft",
        JSON.stringify({ stake, selections: [...selections.values()] }),
      );
    } catch {
      /* ignore */
    }
  }, [selections, stake]);

  const toggleFavorite = (team: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(team)) next.delete(team);
      else next.add(team);
      try {
        localStorage.setItem("boss-favorites", JSON.stringify([...next]));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const togglePick = (fixture: Fixture, market: Market, pick: string, odds: number, label: string) => {
    if (soundOn) popSound();
    setSelections((prev) => {
      const next = new Map(prev);
      const existing = next.get(fixture.id);
      if (existing && existing.market === market && existing.pick === pick) {
        next.delete(fixture.id);
      } else {
        next.set(fixture.id, {
          fixtureId: fixture.id,
          market,
          pick,
          odds,
          label,
          homeHe: fixture.homeHe,
          awayHe: fixture.awayHe,
          kickoffAt: fixture.kickoffAt,
        });
      }
      return next;
    });
  };

  const removeSelection = (id: number) =>
    setSelections((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });

  const selectionList = [...selections.values()].sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt));
  const totalOdds = selectionList.reduce((acc, s) => acc * s.odds, 1);
  const comboPct = comboBonusPct(selectionList.length);
  const potential = Math.floor(stake * totalOdds * (1 + comboPct / 100));
  const pendingCount = slips.filter((s) => s.status === "pending").length;
  const level = levelInfo(slips, data?.wallet.totalWon ?? 0);

  const smartFill = () => {
    const pool = fixtures.filter((f) => f.competition === tab && new Date(f.kickoffAt).getTime() > Date.now());
    const picks = pool.slice(0, 3);
    if (picks.length === 0) {
      setNotice("אין משחקים קרובים בלשונית הזו");
      return;
    }
    const next = new Map<number, Selection>();
    for (const f of picks) {
      const options = [
        { pick: "home", odds: f.oddsHome, label: `1 · ${f.homeHe}` },
        { pick: "draw", odds: f.oddsDraw, label: "X · תיקו" },
        { pick: "away", odds: f.oddsAway, label: `2 · ${f.awayHe}` },
      ];
      const favorite = options.reduce((a, b) => (b.odds < a.odds ? b : a));
      next.set(f.id, {
        fixtureId: f.id,
        market: "1x2",
        pick: favorite.pick,
        odds: favorite.odds,
        label: favorite.label,
        homeHe: f.homeHe,
        awayHe: f.awayHe,
        kickoffAt: f.kickoffAt,
      });
    }
    setSelections(next);
    setSlipOpen(true);
    setNotice("מילאתי טופס עם הפייבוריטים, אפשר לשנות כל בחירה");
  };

  // טפסים מוכנים בלחיצה
  const upcomingAll = () =>
    fixtures
      .filter((f) => new Date(f.kickoffAt).getTime() > Date.now())
      .sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt));

  const presetSafe = () => {
    const pool = upcomingAll().slice(0, 4);
    if (pool.length === 0) return setNotice("אין משחקים קרובים");
    const next = new Map<number, Selection>();
    for (const f of pool) {
      const homeFav = f.oddsHome <= f.oddsAway;
      next.set(f.id, {
        fixtureId: f.id,
        market: "double-chance",
        pick: homeFav ? "1x" : "x2",
        odds: homeFav ? f.oddsDc1x : f.oddsDcX2,
        label: homeFav ? `סיכוי כפול 1X · ${f.homeHe} או תיקו` : `סיכוי כפול X2 · תיקו או ${f.awayHe}`,
        homeHe: f.homeHe,
        awayHe: f.awayHe,
        kickoffAt: f.kickoffAt,
      });
    }
    setSelections(next);
    setSlipOpen(true);
    setNotice("טופס בטוח: סיכוי כפול על הפייבוריטים + בונוס משולב 10%");
  };

  const presetBomb = () => {
    const pool = upcomingAll().slice(0, 3);
    if (pool.length === 0) return setNotice("אין משחקים קרובים");
    const next = new Map<number, Selection>();
    for (const f of pool) {
      const homeUnderdog = f.oddsHome > f.oddsAway;
      next.set(f.id, {
        fixtureId: f.id,
        market: "1x2",
        pick: homeUnderdog ? "home" : "away",
        odds: homeUnderdog ? f.oddsHome : f.oddsAway,
        label: homeUnderdog ? `1 · ${f.homeHe}` : `2 · ${f.awayHe}`,
        homeHe: f.homeHe,
        awayHe: f.awayHe,
        kickoffAt: f.kickoffAt,
      });
    }
    setSelections(next);
    setSlipOpen(true);
    setNotice("טופס פצצה: האנדרדוגים מנצחים. יחס ענק, סיכון ענק");
  };

  const presetBoss = () => {
    const pool = upcomingAll();
    const next = new Map<number, Selection>();
    const hapoel = pool.find(
      (f) => f.homeHe.includes("הפועל פתח תקווה") || f.awayHe.includes("הפועל פתח תקווה"),
    );
    if (hapoel) {
      const homeIsHapoel = hapoel.homeHe.includes("הפועל פתח תקווה");
      const score = hapoel.scoreOdds.find((s) =>
        homeIsHapoel ? s.home === 2 && s.away === 0 : s.home === 0 && s.away === 2,
      );
      if (score) {
        next.set(hapoel.id, {
          fixtureId: hapoel.id,
          market: "exact-score",
          pick: `${score.home}-${score.away}`,
          odds: score.odds,
          label: `תוצאה מדויקת ${score.home}:${score.away}`,
          homeHe: hapoel.homeHe,
          awayHe: hapoel.awayHe,
          kickoffAt: hapoel.kickoffAt,
        });
      }
    }
    for (const f of pool) {
      if (next.size >= 4) break;
      if (next.has(f.id)) continue;
      const homeFav = f.oddsHome <= f.oddsAway;
      next.set(f.id, {
        fixtureId: f.id,
        market: "1x2",
        pick: homeFav ? "home" : "away",
        odds: homeFav ? f.oddsHome : f.oddsAway,
        label: homeFav ? `1 · ${f.homeHe}` : `2 · ${f.awayHe}`,
        homeHe: f.homeHe,
        awayHe: f.awayHe,
        kickoffAt: f.kickoffAt,
      });
    }
    if (next.size === 0) return setNotice("אין משחקים קרובים");
    setSelections(next);
    setSlipOpen(true);
    setNotice(
      hapoel
        ? "הטופס של בוס: 2:0 להפועל פתח תקווה + פייבוריטים + בונוס משולב"
        : "הטופס של בוס: פייבוריטים עם בונוס משולב",
    );
  };

  const searching = search.trim().length > 0;
  const visibleFixtures = useMemo(() => {
    let list = searching
      ? fixtures.filter((f) => {
          const q = search.trim();
          return (
            f.homeHe.includes(q) || f.awayHe.includes(q) ||
            f.homeEn.toLowerCase().includes(q.toLowerCase()) ||
            f.awayEn.toLowerCase().includes(q.toLowerCase())
          );
        })
      : tab === "my-slips"
        ? []
        : fixtures.filter((f) => f.competition === tab);
    if (dateFilter !== "all") {
      const today = dayKey(new Date().toISOString());
      const tomorrow = dayKey(new Date(Date.now() + 24 * 3600_000).toISOString());
      list = list.filter((f) => {
        const k = dayKey(f.kickoffAt);
        if (dateFilter === "today") return k === today;
        if (dateFilter === "tomorrow") return k === tomorrow;
        return new Date(f.kickoffAt).getTime() < Date.now() + 3 * 24 * 3600_000;
      });
    }
    if (favOnly) list = list.filter((f) => favorites.has(f.homeHe) || favorites.has(f.awayHe));
    if (sortMode === "odds") {
      list = [...list].sort(
        (a, b) =>
          Math.max(b.oddsHome, b.oddsDraw, b.oddsAway) - Math.max(a.oddsHome, a.oddsDraw, a.oddsAway),
      );
    }
    return list;
  }, [fixtures, tab, searching, search, dateFilter, favOnly, favorites, sortMode]);

  const featured = !searching && dateFilter === "all" && !favOnly
    ? visibleFixtures.find((f) => new Date(f.kickoffAt).getTime() > now)
    : undefined;

  const ourCupPick = fixtures.find(
    (f) =>
      f.competition === "state-cup" &&
      (f.homeHe.includes("הפועל פתח תקווה") || f.awayHe.includes("הפועל פתח תקווה")) &&
      new Date(f.kickoffAt).getTime() > Date.now(),
  );
  const ourScore = ourCupPick
    ? ourCupPick.scoreOdds.find((s) =>
        ourCupPick.homeHe.includes("הפועל פתח תקווה")
          ? s.home === 2 && s.away === 0
          : s.home === 0 && s.away === 2,
      )
    : undefined;

  const boost = data?.boost ?? null;
  const boostFixture = boost ? fixtures.find((f) => f.id === boost.fixtureId) : undefined;
  const bonus = data?.bonus;

  const addBoost = () => {
    if (!boost || !boostFixture) return;
    togglePick(boostFixture, "boost", boost.pick, boost.boostedOdds, `יחס מוגבר · ${boost.teamHe} מנצחת`);
    setNotice(`היחס המוגבר על ${boost.teamHe} נכנס לטופס: ${fmtOdds(boost.boostedOdds)} במקום ${fmtOdds(boost.baseOdds)}`);
  };

  const promos: { key: string; node: ReactNode }[] = [];
  if (boost && boostFixture) {
    promos.push({
      key: "boost",
      node: (
        <div className="flex flex-wrap items-center gap-3">
          <span className="boost-glow grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[var(--gold-bright)] text-[var(--navy)]">
            <Zap className="h-8 w-8" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-black leading-tight sm:text-2xl">
              יחס מוגבר של היום: {boost.teamHe} מנצחת
            </p>
            <p className="text-sm font-medium text-white/80">
              {boost.homeHe} נגד {boost.awayHe} · {dayLabel(boost.kickoffAt)} {timeLabel(boost.kickoffAt)} ·{" "}
              <span className="odds-num line-through opacity-70">{fmtOdds(boost.baseOdds)}</span>{" "}
              <span className="odds-num text-lg font-black text-[var(--gold-bright)]">{fmtOdds(boost.boostedOdds)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={addBoost}
            className="rounded-full bg-[var(--gold-bright)] px-5 py-2.5 font-black text-[var(--navy)] shadow-lg transition hover:brightness-110"
          >
            הוסף לטופס
          </button>
        </div>
      ),
    });
  }
  if (ourCupPick && ourScore) {
    promos.push({
      key: "cup",
      node: (
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15">
            <Target className="h-8 w-8 text-[var(--gold-bright)]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-black leading-tight sm:text-2xl">
              הניחוש שלנו: <span dir="ltr">2:0</span> להפועל פתח תקווה בגביע
            </p>
            <p className="text-sm font-medium text-white/80">
              {ourCupPick.homeHe} נגד {ourCupPick.awayHe} · {dayLabel(ourCupPick.kickoffAt)}{" "}
              {timeLabel(ourCupPick.kickoffAt)} · יחס{" "}
              <span className="odds-num font-black text-[var(--gold-bright)]">{fmtOdds(ourScore.odds)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              togglePick(
                ourCupPick,
                "exact-score",
                `${ourScore.home}-${ourScore.away}`,
                ourScore.odds,
                `תוצאה מדויקת ${ourScore.home}:${ourScore.away}`,
              );
              setNotice("הניחוש שלנו נכנס לטופס: 2:0 להפועל פתח תקווה בגביע");
            }}
            className="rounded-full bg-white px-5 py-2.5 font-black text-[var(--navy)] shadow-lg transition hover:brightness-110"
          >
            אני איתך
          </button>
        </div>
      ),
    });
  }
  promos.push({
    key: "bonus",
    node: (
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15">
          <Gift className="h-8 w-8 text-[var(--gold-bright)]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-black leading-tight sm:text-2xl">
            {bonus?.available
              ? `הבונוס היומי מחכה: ${fmtCoins(bonus.amount)} מטבעות`
              : "בונוס יומי בכל בוקר, הרצף מעלה את הסכום"}
          </p>
          <p className="text-sm font-medium text-white/80">
            {bonus?.available
              ? `רצף של ${bonus.streak} ${bonus.streak === 1 ? "יום" : "ימים"} — חזור גם מחר בשביל יותר`
              : "הבונוס של היום כבר נאסף, מחר מחכה חדש"}
          </p>
        </div>
        {bonus?.available && (
          <button
            type="button"
            onClick={() => claimBonus.mutate()}
            disabled={claimBonus.isPending}
            className="rounded-full bg-[var(--gold-bright)] px-5 py-2.5 font-black text-[var(--navy)] shadow-lg transition hover:brightness-110 disabled:opacity-50"
          >
            {claimBonus.isPending ? "אוסף…" : "אסוף בונוס"}
          </button>
        )}
      </div>
    ),
  });
  if (data?.spin.available) {
    promos.push({
      key: "wheel",
      node: (
        <div className="flex flex-wrap items-center gap-3">
          <span className="boost-glow grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[var(--gold-bright)] text-[var(--navy)]">
            <Dices className="h-8 w-8" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-black leading-tight sm:text-2xl">גלגל המזל של היום מחכה לך</p>
            <p className="text-sm font-medium text-white/80">
              סיבוב אחד חינם בכל יום — עד <span className="odds-num font-black text-[var(--gold-bright)]">250</span> מטבעות
            </p>
          </div>
          <button
            type="button"
            onClick={() => setWheelOpen(true)}
            className="shine rounded-full bg-[var(--gold-bright)] px-5 py-2.5 font-black text-[var(--navy)] shadow-lg transition hover:brightness-110"
          >
            סובב עכשיו
          </button>
        </div>
      ),
    });
  }
  promos.push({
    key: "exact",
    node: (
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15">
          <Rocket className="h-8 w-8 text-[var(--gold-bright)]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-black leading-tight sm:text-2xl">תוצאה מדויקת = יחס ענק</p>
          <p className="text-sm font-medium text-white/80">
            פתח כל משחק, נחש את התוצאה המדויקת וקבל יחסים של עד 90.00
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTab("ligat-haal");
            setNotice("פתח משחק ולחץ על ״נחש תוצאה מדויקת״");
          }}
          className="rounded-full bg-white px-5 py-2.5 font-black text-[var(--navy)] shadow-lg transition hover:brightness-110"
        >
          למשחקים
        </button>
      </div>
    ),
  });

  useEffect(() => {
    if (promos.length <= 1 || slipOpen || receipt) return;
    const t = setInterval(() => setPromoIdx((i) => (i + 1) % promos.length), 6000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promos.length, slipOpen, receipt]);

  const activePromo = promos[promoIdx % Math.max(1, promos.length)];
  const tickerFixtures = fixtures.filter((f) => new Date(f.kickoffAt).getTime() > now).slice(0, 12);
  const compCounts = (id: Competition) => fixtures.filter((f) => f.competition === id).length;

  const slipPanelProps = {
    selections: selectionList,
    stake,
    setStake,
    totalOdds,
    potential,
    comboPct,
    balance,
    submitting: submit.isPending,
    onSubmit: () => submit.mutate(),
    onRemove: removeSelection,
    onClear: () => setSelections(new Map()),
    onRefill: () => refill.mutate(),
  };

  return (
    <div dir="rtl" className="stadium-bg min-h-screen overflow-x-clip text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--navy)" />

      {/* כותרת אתר */}
      <header className="sticky top-0 z-30 shadow-xl">
        <div className="bg-black/85 text-white">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-1 text-[11px] font-bold text-white/75">
            <span className="flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--gold-bright)]" aria-hidden />
              מטבעות וירטואליים בלבד · בלי כסף אמיתי
            </span>
            <span className="ms-auto hidden sm:block">
              {new Intl.DateTimeFormat("he-IL", {
                timeZone: "Asia/Jerusalem",
                weekday: "long",
                day: "numeric",
                month: "long",
              }).format(new Date(now))}
            </span>
            {data?.status.asOf && (
              <span className="hidden md:block">
                עודכן{" "}
                {new Intl.DateTimeFormat("he-IL", {
                  timeZone: "Asia/Jerusalem",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                }).format(new Date(data.status.asOf))}
              </span>
            )}
          </div>
        </div>
        <div className="diag-stripes header-grad text-white">
          <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 pb-2.5 pt-2.5 sm:gap-3 sm:px-4">
            <button
              type="button"
              onClick={() => {
                setTab("ligat-haal");
                setSearch("");
              }}
              className="flex shrink-0 items-center gap-2.5 text-start"
              aria-label="להמר, לא בכסף, לדף הבית"
            >
              <span className="grid h-10 w-10 shrink-0 -rotate-6 place-items-center rounded-2xl bg-[var(--gold-bright)] text-[var(--navy)] shadow-lg sm:h-11 sm:w-11">
                <Ticket className="h-6 w-6" aria-hidden />
              </span>
              <span className="leading-tight">
                <span className="block whitespace-nowrap text-lg font-black tracking-tight sm:text-xl">
                  להמר, <span className="text-[var(--gold-bright)]">לא בכסף</span>
                </span>
                <span className="hidden text-xs font-medium text-white/75 sm:block">
                  ניחושים, תוצאות מדויקות ויחס מוגבר בכל יום
                </span>
              </span>
            </button>

            <div className="relative mx-2 hidden min-w-0 flex-1 md:block">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/60" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="חפש קבוצה… למשל הפועל פתח תקווה"
                aria-label="חיפוש קבוצה"
                className="w-full rounded-full bg-white/12 py-2.5 pe-4 ps-9 text-sm font-bold text-white placeholder:text-white/55 focus:bg-white/20 focus:outline-none"
              />
            </div>

            <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              {data?.spin.available && (
                <button
                  type="button"
                  onClick={() => setWheelOpen(true)}
                  aria-label="פתח את גלגל המזל היומי"
                  className="boost-glow flex items-center gap-1.5 rounded-full bg-white px-2.5 py-2 text-sm font-black text-[var(--navy)] sm:px-3"
                >
                  <Dices className="h-4 w-4" aria-hidden />
                  <span className="hidden sm:inline">גלגל מזל</span>
                </button>
              )}
              {bonus?.available && (
                <button
                  type="button"
                  onClick={() => claimBonus.mutate()}
                  disabled={claimBonus.isPending}
                  aria-label={`אסוף בונוס יומי של ${bonus.amount} מטבעות`}
                  className="boost-glow flex items-center gap-1 rounded-full bg-[var(--gold-bright)] px-2.5 py-2 text-sm font-black text-[var(--navy)] disabled:opacity-50 sm:px-3"
                >
                  <Gift className="h-4 w-4" aria-hidden />
                  <span className="odds-num">+{fmtCoins(bonus.amount)}</span>
                </button>
              )}
              <span
                className="flex items-center gap-1 rounded-full border border-[var(--gold-bright)]/60 bg-black/30 px-2.5 py-2 text-sm font-black sm:px-3"
                aria-label={`יתרה ${fmtCoins(balance)} מטבעות`}
              >
                <Coins className="h-4 w-4 text-[var(--gold-bright)]" aria-hidden />
                <span className="odds-num">{fmtCoins(balance)}</span>
              </span>
              <button
                type="button"
                aria-label={soundOn ? "השתק צלילים" : "הפעל צלילים"}
                aria-pressed={soundOn}
                onClick={() => {
                  const next = !soundOn;
                  setSoundOn(next);
                  try {
                    localStorage.setItem("boss-sound", next ? "on" : "off");
                  } catch {
                    /* ignore */
                  }
                  if (next) popSound();
                }}
                className="hidden h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-white/25 min-[420px]:grid"
              >
                {soundOn ? <Volume2 className="h-5 w-5" aria-hidden /> : <VolumeX className="h-5 w-5" aria-hidden />}
              </button>
              <button
                type="button"
                aria-label="רענן משחקים"
                onClick={() => refresh.mutate()}
                disabled={refresh.isPending}
                className="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-white/25 disabled:opacity-50"
              >
                <RefreshCw className={`h-5 w-5 ${refresh.isPending ? "animate-spin" : ""}`} aria-hidden />
              </button>
            </div>
          </div>

          <div className="mx-auto max-w-7xl px-4 pb-2 md:hidden">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/60" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="חפש קבוצה…"
                aria-label="חיפוש קבוצה"
                className="w-full rounded-full bg-white/12 py-2 pe-4 ps-9 text-sm font-bold text-white placeholder:text-white/55 focus:bg-white/20 focus:outline-none"
              />
            </div>
          </div>

          <nav aria-label="ליגות" className="mx-auto flex max-w-7xl gap-1.5 px-3 pb-3">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id && !searching;
              const count =
                t.id === "my-slips"
                  ? pendingCount
                  : t.id === "standings"
                    ? 0
                    : compCounts(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setSearch("");
                  }}
                  aria-pressed={active}
                  className={`relative flex min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full px-1 py-2 text-xs font-black transition sm:flex-none sm:gap-1.5 sm:px-4 sm:text-sm ${
                    active
                      ? "bg-[var(--gold-bright)] text-[var(--navy)] shadow-lg"
                      : "bg-white/10 text-white hover:bg-white/20"
                  }`}
                >
                  <Icon className="hidden h-4 w-4 shrink-0 min-[520px]:block" aria-hidden />
                  <span className="sm:hidden">{t.short}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                  {count > 0 && (
                    <span
                      className={`rounded-full px-1 py-0.5 text-[10px] font-black sm:px-1.5 sm:text-[11px] ${
                        t.id === "my-slips"
                          ? "bg-red-500 text-white"
                          : active
                            ? "bg-[var(--navy)] text-white"
                            : "bg-white/20 text-white"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
        <div className="gold-strip h-1" />

        {/* טיקר משחקים קרובים */}
        {tickerFixtures.length > 1 && (
          <div className="overflow-hidden bg-[var(--navy)]/95 py-1.5 text-white" dir="ltr">
            <div className="ticker-track flex w-max gap-8 px-4">
              {[...tickerFixtures, ...tickerFixtures].map((f, i) => (
                <span
                  key={`${f.id}-${i}`}
                  dir="rtl"
                  aria-hidden={i >= tickerFixtures.length}
                  className="flex shrink-0 items-center gap-2 text-xs font-bold text-white/85"
                >
                  <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-black text-[var(--gold-bright)]">
                    {COMP_LABEL[f.competition]}
                  </span>
                  {f.homeHe} נגד {f.awayHe}
                  <span className="odds-num text-white/60">
                    {dayLabel(f.kickoffAt).split("·")[0]} {timeLabel(f.kickoffAt)}
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-40 pt-4 lg:pb-10">
        {notice && (
          <div
            role="status"
            className="card-in mb-3 flex items-center gap-2 rounded-2xl bg-[var(--surface)] px-4 py-3 text-sm font-bold shadow-md"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[var(--gold)]" aria-hidden />
            <span className="flex-1">{notice}</span>
            <button type="button" aria-label="סגור הודעה" onClick={() => setNotice("")} className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface2)]">
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}

        {board.isPending && (
          <div aria-label="טוען" className="space-y-3">
            <div className="skeleton h-36 rounded-3xl" />
            <div className="skeleton h-24 rounded-3xl" />
            <div className="skeleton h-24 rounded-3xl" />
            <div className="skeleton h-24 rounded-3xl" />
          </div>
        )}
        {board.error && (
          <div className="py-16 text-center">
            <p className="font-bold">משהו השתבש בטעינה</p>
            <button
              type="button"
              onClick={() => board.refetch()}
              className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2 font-black text-[var(--on-accent)]"
            >
              נסה שוב
            </button>
          </div>
        )}

        {data && tab !== "my-slips" && tab !== "standings" && (
          <div className="lg:grid lg:grid-cols-[230px_1fr_350px] lg:items-start lg:gap-5">
            {/* סרגל צד */}
            <aside className="sticky top-44 hidden space-y-3 lg:block" aria-label="תפריט וסטטיסטיקה">
              <nav className="overflow-hidden rounded-3xl bg-[var(--surface)] shadow-md" aria-label="ליגות">
                <p className="bg-[var(--surface2)] px-4 py-2.5 text-sm font-black">ליגות וגביעים</p>
                {TABS.filter((t) => t.id !== "my-slips").map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setTab(t.id);
                        setSearch("");
                      }}
                      aria-pressed={tab === t.id && !searching}
                      className={`flex w-full items-center gap-2 px-4 py-3 text-start text-sm font-black transition hover:bg-[var(--surface2)] ${
                        tab === t.id && !searching ? "text-[var(--accent2)] dark:text-[var(--accent)]" : ""
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                      {t.label}
                      {t.id !== "standings" && (
                        <span className="odds-num ms-auto rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs">
                          {compCounts(t.id as Competition)}
                        </span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setTab("my-slips")}
                  className="flex w-full items-center gap-2 border-t border-[var(--border)] px-4 py-3 text-start text-sm font-black transition hover:bg-[var(--surface2)]"
                >
                  <Ticket className="h-4 w-4" aria-hidden />
                  הטפסים שלי
                  {pendingCount > 0 && (
                    <span className="ms-auto rounded-full bg-red-500 px-2 py-0.5 text-xs font-black text-white">
                      {pendingCount} פתוחים
                    </span>
                  )}
                </button>
              </nav>

              <div className="diag-stripes featured-grad rounded-3xl p-4 text-white shadow-md">
                <p className="flex items-center gap-1.5 text-sm font-black">
                  <Medal className="h-4 w-4 text-[var(--gold-bright)]" aria-hidden />
                  הרמה שלך: {level.name}
                </p>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuenow={Math.round(level.progress)} aria-valuemin={0} aria-valuemax={100} aria-label="התקדמות לרמה הבאה">
                  <div className="h-full rounded-full bg-[var(--gold-bright)] transition-all" style={{ width: `${level.progress}%` }} />
                </div>
                <p className="mt-1.5 text-xs font-medium text-white/75">
                  {level.next ? `עוד קצת ואתה ${level.next} — שלח טפסים וזכה` : "הגעת לרמה הכי גבוהה, אגדה"}
                </p>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl bg-white/10 py-2">
                    <dt className="text-[11px] font-bold text-white/70">טפסים</dt>
                    <dd className="odds-num font-black">{slips.length}</dd>
                  </div>
                  <div className="rounded-2xl bg-white/10 py-2">
                    <dt className="text-[11px] font-bold text-white/70">זכיות</dt>
                    <dd className="odds-num font-black">{fmtCoins(data.wallet.totalWon)}</dd>
                  </div>
                  <div className="rounded-2xl bg-white/10 py-2">
                    <dt className="text-[11px] font-bold text-white/70">יתרה</dt>
                    <dd className="odds-num font-black text-[var(--gold-bright)]">{fmtCoins(balance)}</dd>
                  </div>
                </dl>
              </div>

              <button
                type="button"
                onClick={smartFill}
                className="flex w-full items-center justify-center gap-2 rounded-3xl bg-[var(--navy)] px-4 py-3.5 font-black text-white shadow-md transition hover:opacity-90 dark:bg-[var(--surface2)]"
              >
                <Sparkles className="h-5 w-5 text-[var(--gold-bright)]" aria-hidden />
                מלא לי טופס חכם
              </button>

              <button
                type="button"
                onClick={() => setWheelOpen(true)}
                className="diag-stripes green-grad flex w-full items-center justify-center gap-2 rounded-3xl px-4 py-3.5 font-black text-white shadow-md transition hover:brightness-110"
              >
                <Dices className="h-5 w-5 text-[var(--gold-bright)]" aria-hidden />
                {data.spin.available ? "גלגל המזל היומי" : "גלגל המזל — חזור מחר"}
              </button>
            </aside>

            <section aria-label="משחקים" className="min-w-0">
              {/* באנר פרומו מתחלף */}
              {activePromo && !searching && (
                <div
                  className="hero-photo relative overflow-hidden rounded-3xl text-white shadow-xl"
                  style={{ backgroundImage: `url(${stadiumImg})` }}
                >
                  <div className="hero-shade px-4 py-4 sm:px-5">
                  <div key={activePromo.key} className="promo-in">
                    {activePromo.node}
                  </div>
                  {promos.length > 1 && (
                    <div className="mt-3 flex items-center gap-1.5">
                      {promos.map((p, i) => (
                        <button
                          key={p.key}
                          type="button"
                          aria-label={`באנר ${i + 1}`}
                          aria-pressed={i === promoIdx % promos.length}
                          onClick={() => setPromoIdx(i)}
                          className={`h-2 rounded-full transition-all ${
                            i === promoIdx % promos.length ? "w-7 bg-[var(--gold-bright)]" : "w-2 bg-white/40 hover:bg-white/70"
                          }`}
                        />
                      ))}
                      <span className="ms-auto flex gap-1">
                        <button
                          type="button"
                          aria-label="באנר קודם"
                          onClick={() => setPromoIdx((i) => (i - 1 + promos.length) % promos.length)}
                          className="grid h-8 w-8 place-items-center rounded-full bg-white/10 hover:bg-white/25"
                        >
                          <ChevronRight className="h-4 w-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label="באנר הבא"
                          onClick={() => setPromoIdx((i) => (i + 1) % promos.length)}
                          className="grid h-8 w-8 place-items-center rounded-full bg-white/10 hover:bg-white/25"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden />
                        </button>
                      </span>
                    </div>
                  )}
                  </div>
                </div>
              )}

              {/* טפסים מוכנים בלחיצה */}
              {!searching && (
                <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="טפסים מוכנים">
                  <button
                    type="button"
                    onClick={presetSafe}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--surface)] px-2 py-3 text-sm font-black shadow-md transition hover:ring-2 hover:ring-[var(--accent)]"
                  >
                    <Shield className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden />
                    טופס בטוח
                  </button>
                  <button
                    type="button"
                    onClick={presetBoss}
                    className="shine flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--gold-bright)] px-2 py-3 text-sm font-black text-[var(--navy)] shadow-md transition hover:brightness-110"
                  >
                    <Crown className="h-4 w-4 shrink-0" aria-hidden />
                    הטופס של בוס
                  </button>
                  <button
                    type="button"
                    onClick={presetBomb}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--surface)] px-2 py-3 text-sm font-black shadow-md transition hover:ring-2 hover:ring-red-400"
                  >
                    <Bomb className="h-4 w-4 shrink-0 text-red-500" aria-hidden />
                    טופס פצצה
                  </button>
                </div>
              )}

              {featured && (
                <div className="mt-4">
                  <FeaturedMatch
                    fixture={featured}
                    now={now}
                    selected={selections.get(featured.id)}
                    onPick={togglePick}
                  />
                </div>
              )}

              <div className="mb-3 mt-5 flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-black">
                  {searching ? `תוצאות חיפוש: ״${search.trim()}״` : `${COMP_LABEL[tab]} · משחקים קרובים`}
                </h1>
                <span className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-black text-[var(--dim)] shadow-sm">
                  {visibleFixtures.length} משחקים
                </span>
                <button
                  type="button"
                  onClick={smartFill}
                  className="ms-auto flex items-center gap-1.5 rounded-full bg-[var(--navy)] px-4 py-2 text-sm font-black text-white shadow transition hover:opacity-90 dark:bg-[var(--surface2)] lg:hidden"
                >
                  <Sparkles className="h-4 w-4 text-[var(--gold-bright)]" aria-hidden />
                  טופס חכם
                </button>
              </div>

              {/* סינון ומיון */}
              <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="סינון משחקים">
                <CalendarDays className="h-4 w-4 text-[var(--dim)]" aria-hidden />
                {(
                  [
                    ["all", "הכל"],
                    ["today", "היום"],
                    ["tomorrow", "מחר"],
                    ["3days", "3 ימים קרובים"],
                  ] as [DateFilter, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDateFilter(id)}
                    aria-pressed={dateFilter === id}
                    className={`rounded-full px-3 py-1.5 text-xs font-black transition ${
                      dateFilter === id
                        ? "bg-[var(--accent)] text-white shadow"
                        : "bg-[var(--surface)] shadow-sm hover:bg-[var(--surface2)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setFavOnly((v) => !v)}
                  aria-pressed={favOnly}
                  className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black transition ${
                    favOnly
                      ? "bg-[var(--gold-bright)] text-[var(--navy)] shadow"
                      : "bg-[var(--surface)] shadow-sm hover:bg-[var(--surface2)]"
                  }`}
                >
                  <Star className="h-3.5 w-3.5" aria-hidden />
                  המועדפות שלי
                </button>
                <label className="ms-auto flex items-center gap-1.5 text-xs font-black text-[var(--dim)]">
                  <ArrowUpDown className="h-3.5 w-3.5" aria-hidden />
                  מיון
                  <select
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    aria-label="מיון משחקים"
                    className="rounded-full bg-[var(--surface)] px-2.5 py-1.5 text-xs font-black text-[var(--text)] shadow-sm"
                  >
                    <option value="time">לפי שעה</option>
                    <option value="odds">יחס הכי גבוה</option>
                  </select>
                </label>
              </div>

              <FixtureList
                fixtures={visibleFixtures}
                selections={selections}
                onPick={togglePick}
                refreshing={refresh.isPending}
                onRefresh={() => refresh.mutate()}
                grouped={sortMode === "time"}
                favorites={favorites}
                onToggleFavorite={toggleFavorite}
                showCompetition={searching}
                emptyText={
                  searching
                    ? "לא נמצאה קבוצה כזו במשחקים הקרובים"
                    : favOnly
                      ? "אין משחקים של המועדפות כאן — סמן כוכב ליד קבוצה"
                      : "אין כרגע משחקים קרובים בסינון הזה"
                }
              />

              <p className="mt-4 text-xs leading-relaxed text-[var(--dim)]">
                היחסים הם יחסי משחק במטבעות וירטואליים בלבד, לא יחסי הימורים אמיתיים. אין כאן כסף אמיתי, הפקדות או
                משיכות.
                {data.status.asOf &&
                  ` המשחקים עודכנו ${new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(data.status.asOf))}.`}
              </p>
            </section>

            {/* טופס צדדי בדסקטופ */}
            <aside className="sticky top-44 hidden lg:block" aria-label="טופס הניחושים">
              <SlipPanel {...slipPanelProps} />
            </aside>
          </div>
        )}

        {data && tab === "standings" && (
          <StandingsView
            standings={data.standings}
            refreshing={refreshStandings.isPending}
            asOf={data.standingsStatus.asOf}
            onRefresh={() => refreshStandings.mutate()}
            onTeam={(team, comp) => {
              setTab(comp);
              setSearch(team);
            }}
          />
        )}

        {data && tab === "my-slips" && (
          <MySlips
            slips={slips}
            wallet={data.wallet}
            checking={checkResults.isPending}
            onCheck={() => checkResults.mutate()}
            onGoFixtures={() => setTab("ligat-haal")}
            onCashOut={(id) => cashOut.mutate(id)}
            cashingOut={cashOut.isPending}
          />
        )}

        {/* פוטר אתר */}
        {data && (
          <footer className="mt-10 overflow-hidden rounded-3xl bg-[var(--navy)] text-white shadow-xl">
            <div className="gold-strip h-1" />
            <div className="grid gap-6 px-5 py-6 sm:grid-cols-3">
              <div>
                <p className="flex items-center gap-2 text-lg font-black">
                  <span className="grid h-9 w-9 -rotate-6 place-items-center rounded-xl bg-[var(--gold-bright)] text-[var(--navy)]">
                    <Ticket className="h-5 w-5" aria-hidden />
                  </span>
                  להמר, <span className="text-[var(--gold-bright)]">לא בכסף</span>
                </p>
                <p className="mt-2 text-sm font-medium leading-relaxed text-white/70">
                  אתר ניחושי כדורגל: משחקים אמיתיים מליגת העל, גביע המדינה והפרמייר ליג — במטבעות וירטואליים בלבד, בלי כסף אמיתי.
                </p>
              </div>
              <nav aria-label="קישורי אתר">
                <p className="font-black">ליגות</p>
                <ul className="mt-2 space-y-1.5 text-sm font-bold text-white/75">
                  {TABS.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setTab(t.id);
                          setSearch("");
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="transition hover:text-[var(--gold-bright)]"
                      >
                        {t.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>
              <div>
                <p className="font-black">איך זה עובד?</p>
                <ol className="mt-2 list-decimal space-y-1.5 ps-5 text-sm font-medium leading-relaxed text-white/75">
                  <li>בחר ניחושים בלחיצה על היחסים</li>
                  <li>קבע סכום במטבעות ושלח את הטופס</li>
                  <li>אחרי המשחקים בדוק תוצאות וקבל זכייה</li>
                </ol>
                <p className="mt-3 flex items-center gap-1.5 text-xs font-bold text-white/60">
                  <ShieldCheck className="h-4 w-4 text-[var(--gold-bright)]" aria-hidden />
                  משחק הוגן: בלי כסף אמיתי, בלי הפקדות
                </p>
              </div>
            </div>
            <div className="border-t border-white/10 px-5 py-3 text-center text-xs font-bold text-white/55">
              © {new Date(now).getFullYear()} להמר, לא בכסף · ניחושי כדורגל במטבעות וירטואליים בלבד
            </div>
          </footer>
        )}
      </main>

      {/* סרגל טופס בנייד */}
      {data && tab !== "my-slips" && selectionList.length > 0 && !slipOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
          <div className="diag-stripes mx-3 mb-3 rounded-3xl bg-[var(--navy)] p-3 text-white shadow-2xl pb-safe">
            <button
              type="button"
              onClick={() => setSlipOpen(true)}
              className="flex w-full items-center gap-3 text-start"
              aria-label={`פתח טופס, ${selectionList.length} ניחושים, יחס כולל ${fmtOdds(totalOdds)}`}
            >
              <span
                key={selectionList.length}
                className="slip-pop grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[var(--accent)] text-lg font-black text-white"
              >
                {selectionList.length}
              </span>
              <span className="leading-tight">
                <span className="block font-black">הטופס שלי</span>
                <span className="block text-xs text-white/75">
                  יחס כולל <span className="odds-num font-black text-white">{fmtOdds(totalOdds)}</span> · זכייה אפשרית{" "}
                  <span className="odds-num font-black text-[var(--gold-bright)]">{fmtCoins(potential)}</span> מטבעות
                </span>
              </span>
              <span className="ms-auto rounded-full bg-[var(--accent)] px-4 py-2 font-black text-white">לשליחה</span>
            </button>
          </div>
        </div>
      )}

      {/* מגירת טופס בנייד */}
      {slipOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="טופס הניחושים">
          <button type="button" aria-label="סגור טופס" className="absolute inset-0 bg-black/60" onClick={() => setSlipOpen(false)} />
          <div className="sheet-up absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-4 pb-safe shadow-2xl">
            <SlipPanel {...slipPanelProps} onClose={() => setSlipOpen(false)} />
          </div>
        </div>
      )}

      {/* גלגל מזל */}
      {wheelOpen && data && (
        <WheelModal
          segments={data.spin.segments}
          available={data.spin.available}
          soundOn={soundOn}
          onClose={() => setWheelOpen(false)}
          onWon={(amount) => setNotice(`גלגל המזל נתן לך ${fmtCoins(amount)} מטבעות!`)}
        />
      )}

      {/* קבלה אחרי שליחה */}
      {receipt && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="הטופס נשלח">
          <div className="sheet-up relative w-full max-w-sm overflow-hidden rounded-3xl bg-[var(--surface)] text-center shadow-2xl">
            <div className="relative">
              <img src={trophyImg} alt="" className="h-44 w-full object-cover object-[center_30%]" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" aria-hidden />
              <Confetti />
              <p className="absolute inset-x-0 bottom-2 flex items-center justify-center gap-2 text-2xl font-black text-white">
                <BadgeCheck className="h-7 w-7 text-[var(--gold-bright)]" aria-hidden />
                הטופס נשלח, בוס!
              </p>
            </div>
            <div className="p-6 pt-4">
            <p className="text-sm text-[var(--dim)]">
              טופס מספר {receipt.slipId} · יחס כולל <span className="odds-num font-black">{fmtOdds(receipt.totalOdds)}</span>
              {receipt.comboBonusPct > 0 && (
                <span className="font-black text-[var(--gold)]"> · בונוס משולב +{receipt.comboBonusPct}%</span>
              )}
            </p>
            <p className="mt-3 text-lg font-black">
              זכייה אפשרית: <span className="odds-num text-[var(--gold)]">{fmtCoins(receipt.potential)}</span> מטבעות
            </p>
            <button
              type="button"
              onClick={async () => {
                const ok = await copyText(
                  [
                    `להמר, לא בכסף · טופס ${receipt.slipId}`,
                    ...receipt.lines,
                    `סכום: ${fmtCoins(receipt.stake)} מטבעות · יחס כולל ${fmtOdds(receipt.totalOdds)} · זכייה אפשרית ${fmtCoins(receipt.potential)}`,
                  ].join("\n"),
                );
                setNotice(ok ? "הטופס הועתק, אפשר להדביק ולשלוח לחברים" : "ההעתקה לא הצליחה במכשיר הזה");
              }}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--surface2)] py-2.5 font-black"
            >
              <Copy className="h-4 w-4" aria-hidden />
              העתק את הטופס
            </button>
            <div className="relative mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setReceipt(null);
                  setTab("my-slips");
                }}
                className="flex-1 rounded-full bg-[var(--accent)] py-3 font-black text-[var(--on-accent)]"
              >
                לטפסים שלי
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="flex-1 rounded-full bg-[var(--surface2)] py-3 font-bold"
              >
                עוד טופס
              </button>
            </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Confetti() {
  const colors = ["#22c55e", "#f5c518", "#1d4ed8", "#dc2626", "#7c3aed"];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 overflow-hidden">
      {Array.from({ length: 24 }, (_, i) => (
        <span
          key={i}
          className="confetti-piece absolute top-0 h-2.5 w-1.5 rounded-sm"
          style={{
            left: `${(i * 41) % 100}%`,
            background: colors[i % colors.length],
            animationDelay: `${(i % 8) * 0.12}s`,
          }}
        />
      ))}
    </div>
  );
}

type OnPick = (f: Fixture, market: Market, pick: string, odds: number, label: string) => void;

// סיכויים משתמעים מהיחסים, מנורמלים ל־100%
function impliedPercents(f: Fixture) {
  const raw = [1 / f.oddsHome, 1 / f.oddsDraw, 1 / f.oddsAway];
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((r) => Math.round((r / sum) * 100));
}

function CountdownBoxes({ kickoffAt }: { kickoffAt: string }) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const diff = Math.max(0, new Date(kickoffAt).getTime() - nowMs);
  const totalSecs = Math.floor(diff / 1000);
  const units = [
    { value: Math.floor(totalSecs / 86400), label: "ימים" },
    { value: Math.floor((totalSecs % 86400) / 3600), label: "שעות" },
    { value: Math.floor((totalSecs % 3600) / 60), label: "דקות" },
    { value: totalSecs % 60, label: "שניות" },
  ];
  return (
    <div
      className="flex items-stretch justify-center gap-1.5"
      role="timer"
      aria-label={`נותרו ${countdownLabel(kickoffAt, nowMs)} לשריקת הפתיחה`}
    >
      {units.map((u) => (
        <span
          key={u.label}
          className="min-w-14 rounded-2xl bg-black/45 px-2 py-1.5 text-center ring-1 ring-white/25 backdrop-blur-sm"
          aria-hidden
        >
          <span key={u.value} className="tick-pop odds-num block text-2xl font-black leading-none text-[var(--gold-bright)]">
            {String(u.value).padStart(2, "0")}
          </span>
          <span className="mt-0.5 block text-[10px] font-black text-white/75">{u.label}</span>
        </span>
      ))}
    </div>
  );
}

function FeaturedMatch({
  fixture,
  now,
  selected,
  onPick,
}: {
  fixture: Fixture;
  now: number;
  selected: Selection | undefined;
  onPick: OnPick;
}) {
  const hotScores = [...fixture.scoreOdds].sort((a, b) => a.odds - b.odds).slice(0, 4);
  const [pHome = 0, pDraw = 0, pAway = 0] = impliedPercents(fixture);
  return (
    <section
      aria-label={`המשחק הבא: ${fixture.homeHe} נגד ${fixture.awayHe}`}
      className="card-in hero-photo overflow-hidden rounded-3xl text-white shadow-xl"
      style={{ backgroundImage: `url(${stadiumImg})` }}
    >
      <div className="hero-shade">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3.5">
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--gold-bright)] px-3 py-1 text-xs font-black text-[var(--navy)]">
          <Flame className="h-3.5 w-3.5" aria-hidden />
          המשחק הבא · {COMP_LABEL[fixture.competition]}
        </span>
        <span className="flex items-center gap-1 text-xs font-bold text-white/80">
          <Timer className="h-3.5 w-3.5" aria-hidden />
          {dayLabel(fixture.kickoffAt)} · {timeLabel(fixture.kickoffAt)} · {countdownLabel(fixture.kickoffAt, now)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-4">
        <div className="flex flex-1 flex-col items-center gap-2 text-center">
          <TeamBadge name={fixture.homeHe} size="lg" />
          <p className="text-base font-black leading-tight">{fixture.homeHe}</p>
        </div>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/40 text-[var(--gold-bright)] ring-1 ring-white/25 backdrop-blur-sm">
          <Swords className="h-5 w-5" aria-hidden />
          <span className="sr-only">נגד</span>
        </span>
        <div className="flex flex-1 flex-col items-center gap-2 text-center">
          <TeamBadge name={fixture.awayHe} size="lg" />
          <p className="text-base font-black leading-tight">{fixture.awayHe}</p>
        </div>
      </div>

      <div className="px-4 pt-3">
        <CountdownBoxes kickoffAt={fixture.kickoffAt} />
      </div>

      <div className="px-4 pt-3" aria-label={`סיכויים: ${fixture.homeHe} ${pHome} אחוז, תיקו ${pDraw} אחוז, ${fixture.awayHe} ${pAway} אחוז`}>
        <div className="flex h-2.5 overflow-hidden rounded-full" aria-hidden>
          <div className="bg-[var(--accent)] transition-all" style={{ width: `${pHome}%` }} />
          <div className="bg-white/50 transition-all" style={{ width: `${pDraw}%` }} />
          <div className="bg-[#3b82f6] transition-all" style={{ width: `${pAway}%` }} />
        </div>
        <div className="mt-1 flex justify-between text-[11px] font-black text-white/80" aria-hidden>
          <span className="odds-num">{pHome}%</span>
          <span className="odds-num">תיקו {pDraw}%</span>
          <span className="odds-num">{pAway}%</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 px-4 pt-2" role="group" aria-label="ניחוש למשחק המרכזי">
        <OddsButton dark label="1" sub={fixture.homeHe} odds={fixture.oddsHome}
          active={selected?.market === "1x2" && selected.pick === "home"}
          onClick={() => onPick(fixture, "1x2", "home", fixture.oddsHome, `1 · ${fixture.homeHe}`)} />
        <OddsButton dark label="X" sub="תיקו" odds={fixture.oddsDraw}
          active={selected?.market === "1x2" && selected.pick === "draw"}
          onClick={() => onPick(fixture, "1x2", "draw", fixture.oddsDraw, "X · תיקו")} />
        <OddsButton dark label="2" sub={fixture.awayHe} odds={fixture.oddsAway}
          active={selected?.market === "1x2" && selected.pick === "away"}
          onClick={() => onPick(fixture, "1x2", "away", fixture.oddsAway, `2 · ${fixture.awayHe}`)} />
      </div>

      <div className="px-4 pb-4 pt-3">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-black text-white/85">
          <Target className="h-4 w-4 text-[var(--gold-bright)]" aria-hidden />
          תוצאות מדויקות חמות — פגע בול וקבל יחס ענק
        </p>
        <div className="grid grid-cols-4 gap-2">
          {hotScores.map((s) => {
            const active = selected?.market === "exact-score" && selected.pick === `${s.home}-${s.away}`;
            return (
              <button
                key={`${s.home}-${s.away}`}
                type="button"
                aria-pressed={active}
                aria-label={`תוצאה מדויקת ${s.home}:${s.away}, יחס ${fmtOdds(s.odds)}`}
                onClick={() =>
                  onPick(fixture, "exact-score", `${s.home}-${s.away}`, s.odds, `תוצאה מדויקת ${s.home}:${s.away}`)
                }
                className={`rounded-2xl px-1 py-2 text-center transition ${
                  active
                    ? "bg-[var(--gold-bright)] text-[var(--navy)] shadow-lg"
                    : "bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20"
                }`}
              >
                <span dir="ltr" className="odds-num block text-lg font-black leading-tight">
                  {s.home}:{s.away}
                </span>
                <span className={`odds-num block text-xs font-black ${active ? "" : "text-[var(--gold-bright)]"}`}>
                  {fmtOdds(s.odds)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      </div>
    </section>
  );
}

function FixtureList({
  fixtures,
  selections,
  onPick,
  refreshing,
  onRefresh,
  grouped,
  favorites,
  onToggleFavorite,
  showCompetition,
  emptyText,
}: {
  fixtures: Fixture[];
  selections: Map<number, Selection>;
  onPick: OnPick;
  refreshing: boolean;
  onRefresh: () => void;
  grouped: boolean;
  favorites: Set<string>;
  onToggleFavorite: (team: string) => void;
  showCompetition: boolean;
  emptyText: string;
}) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  if (fixtures.length === 0) {
    return (
      <div className="rounded-3xl bg-[var(--surface)] px-4 py-12 text-center shadow-md">
        <Search className="mx-auto h-10 w-10 text-[var(--dim)]" aria-hidden />
        <p className="mt-2 font-black">{refreshing ? "מחפש משחקים קרובים…" : emptyText}</p>
        {!refreshing && (
          <button
            type="button"
            onClick={onRefresh}
            className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2 font-black text-[var(--on-accent)]"
          >
            רענן משחקים
          </button>
        )}
      </div>
    );
  }

  const renderCard = (f: Fixture, i: number) => {
    const started = new Date(f.kickoffAt).getTime() <= Date.now();
    const selected = selections.get(f.id);
    const isOpen = expanded.has(f.id);
    const [pHome = 0, , pAway = 0] = impliedPercents(f);
    return (
      <li
        key={f.id}
        className="card-in rounded-3xl bg-[var(--surface)] p-3.5 shadow-md"
        style={{ animationDelay: `${Math.min(i, 6) * 45}ms` }}
      >
        <div className="flex items-center gap-2">
          <TeamBadge name={f.homeHe} size="sm" />
          <p className="min-w-0 flex-1 font-black leading-snug">
            {f.homeHe}{" "}
            <button
              type="button"
              onClick={() => onToggleFavorite(f.homeHe)}
              aria-pressed={favorites.has(f.homeHe)}
              aria-label={`${favorites.has(f.homeHe) ? "הסר את" : "הוסף את"} ${f.homeHe} ${favorites.has(f.homeHe) ? "מהמועדפות" : "למועדפות"}`}
              className="inline-grid h-6 w-6 place-items-center rounded-full align-middle hover:bg-[var(--surface2)]"
            >
              <Star
                className={`h-4 w-4 ${favorites.has(f.homeHe) ? "fill-[var(--gold-bright)] text-[var(--gold)]" : "text-[var(--dim)]"}`}
                aria-hidden
              />
            </button>{" "}
            <span className="font-medium text-[var(--dim)]">נגד</span> {f.awayHe}{" "}
            <button
              type="button"
              onClick={() => onToggleFavorite(f.awayHe)}
              aria-pressed={favorites.has(f.awayHe)}
              aria-label={`${favorites.has(f.awayHe) ? "הסר את" : "הוסף את"} ${f.awayHe} ${favorites.has(f.awayHe) ? "מהמועדפות" : "למועדפות"}`}
              className="inline-grid h-6 w-6 place-items-center rounded-full align-middle hover:bg-[var(--surface2)]"
            >
              <Star
                className={`h-4 w-4 ${favorites.has(f.awayHe) ? "fill-[var(--gold-bright)] text-[var(--gold)]" : "text-[var(--dim)]"}`}
                aria-hidden
              />
            </button>
            {showCompetition && (
              <span className="ms-1 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-black text-[var(--dim)]">
                {COMP_LABEL[f.competition]}
              </span>
            )}
          </p>
          <TeamBadge name={f.awayHe} size="sm" />
          {started ? (
            <span className="flex shrink-0 items-center gap-1.5 text-xs font-black text-red-500">
              <span className="live-dot h-2 w-2 rounded-full bg-red-500" aria-hidden />
              התחיל
            </span>
          ) : (
            <span className="odds-num shrink-0 rounded-lg bg-[var(--navy)] px-2 py-1 text-sm font-black text-white dark:bg-[var(--surface2)]">
              {timeLabel(f.kickoffAt)}
            </span>
          )}
        </div>

        <div className="mt-2 flex items-center gap-2 text-[11px] font-black text-[var(--dim)]" aria-hidden>
          <span className="odds-num">{pHome}%</span>
          <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface2)]">
            <div className="bg-[var(--accent)]" style={{ width: `${pHome}%` }} />
            <div className="bg-[var(--border)]" style={{ width: `${100 - pHome - pAway}%` }} />
            <div className="bg-[#3b82f6]" style={{ width: `${pAway}%` }} />
          </div>
          <span className="odds-num">{pAway}%</span>
        </div>

        {selected && (
          <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-[var(--accent)]/12 px-3 py-1.5 text-xs font-black text-[var(--accent2)] dark:text-[var(--accent)]">
            <Check className="h-4 w-4" aria-hidden />
            בטופס: {selected.label} · יחס <span className="odds-num">{fmtOdds(selected.odds)}</span>
          </p>
        )}

        <div className="mt-2.5 grid grid-cols-3 gap-2" role="group" aria-label={`ניחוש למשחק ${f.homeHe} נגד ${f.awayHe}`}>
          <OddsButton label="1" sub={f.homeHe} odds={f.oddsHome}
            active={selected?.market === "1x2" && selected.pick === "home"} disabled={started}
            onClick={() => onPick(f, "1x2", "home", f.oddsHome, `1 · ${f.homeHe}`)} />
          <OddsButton label="X" sub="תיקו" odds={f.oddsDraw}
            active={selected?.market === "1x2" && selected.pick === "draw"} disabled={started}
            onClick={() => onPick(f, "1x2", "draw", f.oddsDraw, "X · תיקו")} />
          <OddsButton label="2" sub={f.awayHe} odds={f.oddsAway}
            active={selected?.market === "1x2" && selected.pick === "away"} disabled={started}
            onClick={() => onPick(f, "1x2", "away", f.oddsAway, `2 · ${f.awayHe}`)} />
        </div>

        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() =>
            setExpanded((prev) => {
              const next = new Set(prev);
              if (next.has(f.id)) next.delete(f.id);
              else next.add(f.id);
              return next;
            })
          }
          className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--surface2)] px-3 py-2 text-sm font-black text-[var(--text)] transition hover:brightness-95 dark:hover:brightness-125"
        >
          <Target className="h-4 w-4 text-[var(--gold)]" aria-hidden />
          נחש תוצאה מדויקת ועוד יחסים
          <ChevronDown className={`h-4 w-4 transition ${isOpen ? "rotate-180" : ""}`} aria-hidden />
        </button>

        {isOpen && (
          <div className="pt-3">
            <ScoreChips fixture={f} selected={selected} disabled={started} onPick={onPick} />
            <p className="mb-2 mt-4 flex items-center gap-1.5 text-xs font-black text-[var(--dim)]">
              <Shield className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden />
              סיכוי כפול — שניים מתוך שלושה
            </p>
            <div className="grid grid-cols-3 gap-2">
              <OddsButton label="1X" sub={`${f.homeHe} או תיקו`} odds={f.oddsDc1x}
                active={selected?.market === "double-chance" && selected.pick === "1x"} disabled={started}
                onClick={() => onPick(f, "double-chance", "1x", f.oddsDc1x, `סיכוי כפול 1X · ${f.homeHe} או תיקו`)} />
              <OddsButton label="12" sub="בלי תיקו" odds={f.oddsDc12}
                active={selected?.market === "double-chance" && selected.pick === "12"} disabled={started}
                onClick={() => onPick(f, "double-chance", "12", f.oddsDc12, "סיכוי כפול 12 · בלי תיקו")} />
              <OddsButton label="X2" sub={`תיקו או ${f.awayHe}`} odds={f.oddsDcX2}
                active={selected?.market === "double-chance" && selected.pick === "x2"} disabled={started}
                onClick={() => onPick(f, "double-chance", "x2", f.oddsDcX2, `סיכוי כפול X2 · תיקו או ${f.awayHe}`)} />
            </div>
            <p className="mb-2 mt-4 text-xs font-black text-[var(--dim)]">שערים במשחק</p>
            <div className="grid grid-cols-2 gap-2">
              <OddsButton label="מעל 1.5" sub="שערים במשחק" odds={f.oddsOver15}
                active={selected?.market === "over-under-15" && selected.pick === "over"} disabled={started}
                onClick={() => onPick(f, "over-under-15", "over", f.oddsOver15, "מעל 1.5 שערים")} />
              <OddsButton label="מתחת 1.5" sub="שערים במשחק" odds={f.oddsUnder15}
                active={selected?.market === "over-under-15" && selected.pick === "under"} disabled={started}
                onClick={() => onPick(f, "over-under-15", "under", f.oddsUnder15, "מתחת 1.5 שערים")} />
              <OddsButton label="מעל 2.5" sub="שערים במשחק" odds={f.oddsOver}
                active={selected?.market === "over-under" && selected.pick === "over"} disabled={started}
                onClick={() => onPick(f, "over-under", "over", f.oddsOver, "מעל 2.5 שערים")} />
              <OddsButton label="מתחת 2.5" sub="שערים במשחק" odds={f.oddsUnder}
                active={selected?.market === "over-under" && selected.pick === "under"} disabled={started}
                onClick={() => onPick(f, "over-under", "under", f.oddsUnder, "מתחת 2.5 שערים")} />
              <OddsButton label="מעל 3.5" sub="חגיגת שערים" odds={f.oddsOver35}
                active={selected?.market === "over-under-35" && selected.pick === "over"} disabled={started}
                onClick={() => onPick(f, "over-under-35", "over", f.oddsOver35, "מעל 3.5 שערים")} />
              <OddsButton label="מתחת 3.5" sub="שערים במשחק" odds={f.oddsUnder35}
                active={selected?.market === "over-under-35" && selected.pick === "under"} disabled={started}
                onClick={() => onPick(f, "over-under-35", "under", f.oddsUnder35, "מתחת 3.5 שערים")} />
              <OddsButton label="שתיהן יבקיעו" sub="כן" odds={f.oddsBttsYes}
                active={selected?.market === "btts" && selected.pick === "yes"} disabled={started}
                onClick={() => onPick(f, "btts", "yes", f.oddsBttsYes, "שתי הקבוצות יבקיעו")} />
              <OddsButton label="שתיהן יבקיעו" sub="לא" odds={f.oddsBttsNo}
                active={selected?.market === "btts" && selected.pick === "no"} disabled={started}
                onClick={() => onPick(f, "btts", "no", f.oddsBttsNo, "לא שתי הקבוצות יבקיעו")} />
            </div>
          </div>
        )}
      </li>
    );
  };

  if (!grouped) {
    return <ul className="space-y-2.5">{fixtures.map(renderCard)}</ul>;
  }

  const groups = new Map<string, Fixture[]>();
  for (const f of fixtures) {
    const key = dayKey(f.kickoffAt);
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return (
    <div className="space-y-5">
      {[...groups.entries()].map(([key, dayFixtures]) => (
        <section key={key} aria-label={dayLabel(dayFixtures[0]?.kickoffAt ?? "")}>
          <h2 className="mb-2 flex items-center gap-2 text-sm font-black text-[var(--dim)]">
            <span className="h-px flex-1 bg-[var(--border)]" aria-hidden />
            {dayLabel(dayFixtures[0]?.kickoffAt ?? "")}
            <span className="h-px flex-1 bg-[var(--border)]" aria-hidden />
          </h2>
          <ul className="space-y-2.5">{dayFixtures.map(renderCard)}</ul>
        </section>
      ))}
    </div>
  );
}

function ScoreChips({
  fixture,
  selected,
  disabled,
  onPick,
}: {
  fixture: Fixture;
  selected: Selection | undefined;
  disabled: boolean;
  onPick: OnPick;
}) {
  const likeliest = fixture.scoreOdds.reduce((a, b) => (b.odds < a.odds ? b : a), fixture.scoreOdds[0] ?? { home: 1, away: 1, odds: 0 });
  const groups: { title: string; scores: Fixture["scoreOdds"] }[] = [
    { title: `ניצחון ${fixture.homeHe}`, scores: fixture.scoreOdds.filter((s) => s.home > s.away) },
    { title: "תיקו", scores: fixture.scoreOdds.filter((s) => s.home === s.away) },
    { title: `ניצחון ${fixture.awayHe}`, scores: fixture.scoreOdds.filter((s) => s.away > s.home) },
  ];
  return (
    <div>
      <p className="mb-1 flex flex-wrap items-center gap-1.5 text-sm font-black">
        <Target className="h-4 w-4 text-[var(--gold)]" aria-hidden />
        תוצאה מדויקת
        <span className="text-xs font-bold text-[var(--dim)]">התוצאה היא בית:חוץ · פגיעה בול = יחס ענק</span>
      </p>
      {groups.map((group) => (
        <div key={group.title} className="mt-2.5">
          <p className="mb-1.5 text-xs font-black text-[var(--dim)]">{group.title}</p>
          <div className="grid grid-cols-5 gap-1.5">
            {group.scores.map((s) => {
              const active = selected?.market === "exact-score" && selected.pick === `${s.home}-${s.away}`;
              const hot = s.home === likeliest.home && s.away === likeliest.away;
              return (
                <button
                  key={`${s.home}-${s.away}`}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  aria-label={`תוצאה מדויקת ${s.home}:${s.away}, יחס ${fmtOdds(s.odds)}${hot ? ", הכי סביר" : ""}`}
                  onClick={() =>
                    onPick(fixture, "exact-score", `${s.home}-${s.away}`, s.odds, `תוצאה מדויקת ${s.home}:${s.away}`)
                  }
                  style={
                    active
                      ? undefined
                      : {
                          backgroundColor: `rgba(245, 197, 24, ${Math.min(0.5, Math.max(0.05, 1.6 / s.odds))})`,
                        }
                  }
                  className={`relative rounded-xl px-0.5 py-1.5 text-center transition disabled:opacity-40 ${
                    active
                      ? "bg-[var(--gold-bright)] text-[var(--navy)] shadow-md"
                      : "hover:ring-2 hover:ring-[var(--gold-bright)]"
                  }`}
                >
                  {hot && !active && (
                    <Flame className="absolute -top-1.5 start-1 h-3.5 w-3.5 text-orange-500" aria-hidden />
                  )}
                  <span dir="ltr" className="odds-num block text-base font-black leading-tight">
                    {s.home}:{s.away}
                  </span>
                  <span className={`odds-num block text-[11px] font-black ${active ? "" : "text-[var(--gold)]"}`}>
                    {fmtOdds(s.odds)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function OddsButton({
  label,
  sub,
  odds,
  active,
  disabled = false,
  dark = false,
  onClick,
}: {
  label: string;
  sub: string;
  odds: number;
  active: boolean;
  disabled?: boolean;
  dark?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-label={`${label} ${sub}, יחס ${fmtOdds(odds)}`}
      className={`min-h-14 rounded-2xl px-2 py-2 text-center transition disabled:opacity-40 ${
        active
          ? "bg-[var(--accent)] text-white shadow-lg ring-2 ring-[var(--gold-bright)]"
          : dark
            ? "bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20"
            : "bg-[var(--surface2)] hover:ring-2 hover:ring-[var(--accent)]"
      }`}
    >
      <span className="block truncate text-xs font-bold opacity-85">
        {label} · {sub}
      </span>
      <span className="odds-num block text-xl font-black leading-tight">{fmtOdds(odds)}</span>
    </button>
  );
}

function SlipPanel({
  selections,
  stake,
  setStake,
  totalOdds,
  potential,
  comboPct,
  balance,
  submitting,
  onSubmit,
  onRemove,
  onClear,
  onRefill,
  onClose,
}: {
  selections: Selection[];
  stake: number;
  setStake: (n: number) => void;
  totalOdds: number;
  potential: number;
  comboPct: number;
  balance: number;
  submitting: boolean;
  onSubmit: () => void;
  onRemove: (fixtureId: number) => void;
  onClear: () => void;
  onRefill: () => void;
  onClose?: () => void;
}) {
  const [stakeError, setStakeError] = useState("");
  const [copied, setCopied] = useState(false);
  const canSubmit = selections.length > 0 && stake >= 5 && stake <= balance && !submitting;
  const profit = potential - stake;
  return (
    <div className="overflow-hidden rounded-3xl bg-[var(--surface)] shadow-xl lg:border lg:border-[var(--border)]">
      <div className="diag-stripes header-grad flex items-center gap-2 px-4 py-3 text-white">
        <Ticket className="h-5 w-5 text-[var(--gold-bright)]" aria-hidden />
        <h2 className="text-lg font-black">הטופס שלי</h2>
        {selections.length > 0 && (
          <span className="rounded-full bg-[var(--gold-bright)] px-2 py-0.5 text-xs font-black text-[var(--navy)]">
            {selections.length} ניחושים
          </span>
        )}
        {onClose && (
          <button type="button" aria-label="סגור" onClick={onClose} className="ms-auto grid h-9 w-9 place-items-center rounded-full bg-white/15">
            <X className="h-5 w-5" aria-hidden />
          </button>
        )}
      </div>

      <div className="p-4">
        {selections.length === 0 ? (
          <div className="py-6 text-center">
            <Target className="mx-auto h-10 w-10 text-[var(--dim)]" aria-hidden />
            <p className="mt-2 text-sm font-bold text-[var(--dim)]">
              הטופס ריק. לחץ על יחס במשחק, נסה את היחס המוגבר, או נחש תוצאה מדויקת ליחס ענק.
            </p>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs font-bold text-[var(--dim)]">
              <Wallet className="h-4 w-4" aria-hidden />
              יתרה: <span className="odds-num font-black text-[var(--gold)]">{fmtCoins(balance)}</span> מטבעות
            </p>
          </div>
        ) : (
          <>
            <ul className="space-y-2">
              {selections.map((s) => (
                <li key={s.fixtureId} className="flex items-center gap-2 rounded-2xl bg-[var(--surface2)] px-3 py-2">
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-sm font-black">
                      {s.homeHe} נגד {s.awayHe}
                    </p>
                    <p className="text-xs font-medium text-[var(--dim)]">
                      {s.label} · {dayLabel(s.kickoffAt)} {timeLabel(s.kickoffAt)}
                    </p>
                  </div>
                  <span
                    className={`odds-num ms-auto shrink-0 rounded-lg px-2 py-1 font-black ${
                      s.market === "boost"
                        ? "bg-[var(--gold-bright)] text-[var(--navy)]"
                        : "bg-[var(--accent)] text-white"
                    }`}
                  >
                    {fmtOdds(s.odds)}
                  </span>
                  <button
                    type="button"
                    aria-label={`הסר את ${s.homeHe} נגד ${s.awayHe} מהטופס`}
                    onClick={() => onRemove(s.fixtureId)}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-[var(--surface)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>

            <div className="mt-4">
              <label htmlFor="stake-input" className="text-sm font-black">
                סכום במטבעות
              </label>
              <div className="mt-1.5 flex gap-1.5">
                {[10, 20, 50, 100].map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    onClick={() => {
                      setStake(amount);
                      setStakeError("");
                    }}
                    aria-pressed={stake === amount}
                    className={`flex-1 rounded-full py-2 text-sm font-black transition ${
                      stake === amount
                        ? "bg-[var(--navy)] text-white dark:bg-[var(--gold-bright)] dark:text-[var(--navy)]"
                        : "bg-[var(--surface2)]"
                    }`}
                  >
                    {amount}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setStake(balance);
                    setStakeError("");
                  }}
                  aria-pressed={stake === balance && balance > 0}
                  className={`flex-1 rounded-full py-2 text-sm font-black transition ${
                    stake === balance && balance > 0
                      ? "bg-[var(--navy)] text-white dark:bg-[var(--gold-bright)] dark:text-[var(--navy)]"
                      : "bg-[var(--surface2)]"
                  }`}
                >
                  הכל
                </button>
                <input
                  id="stake-input"
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={100000}
                  value={stake}
                  aria-label="סכום במטבעות"
                  onChange={(e) => {
                    const v = Math.floor(Number(e.target.value));
                    setStake(Number.isFinite(v) ? v : 0);
                    setStakeError("");
                  }}
                  className="odds-num w-20 rounded-full bg-[var(--surface2)] px-2 py-2 text-center font-black outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
              {stakeError && <p className="mt-1 text-xs font-bold text-red-500">{stakeError}</p>}
              {stake > balance && (
                <p className="mt-1 text-xs font-bold text-red-500">
                  הסכום גבוה מהיתרה ({fmtCoins(balance)} מטבעות)
                </p>
              )}
            </div>

            <dl className="mt-4 space-y-1.5 border-t-2 border-dashed border-[var(--border)] pt-3 text-sm font-bold">
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">סוג טופס</dt>
                <dd className="font-black">{selections.length === 1 ? "יחיד" : `משולב ×${selections.length}`}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">יחס כולל</dt>
                <dd className="odds-num font-black">{fmtOdds(totalOdds)}</dd>
              </div>
              {comboPct > 0 ? (
                <div className="flex justify-between text-[var(--gold)]">
                  <dt className="flex items-center gap-1 font-black">
                    <Flame className="h-4 w-4" aria-hidden />
                    בונוס טופס משולב
                  </dt>
                  <dd className="odds-num font-black">+{comboPct}% לזכייה</dd>
                </div>
              ) : (
                selections.length >= 2 && (
                  <p className="rounded-xl bg-[var(--gold-bright)]/15 px-3 py-1.5 text-xs font-black text-[var(--gold)]">
                    עוד {4 - selections.length} {4 - selections.length === 1 ? "ניחוש" : "ניחושים"} ומקבלים בונוס
                    משולב +10% לזכייה
                  </p>
                )
              )}
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">רווח אפשרי</dt>
                <dd className="odds-num font-black text-[var(--accent2)] dark:text-[var(--accent)]">
                  +{fmtCoins(profit)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between">
                <dt className="font-black">זכייה אפשרית</dt>
                <dd className="odds-num text-2xl font-black text-[var(--gold)]">{fmtCoins(potential)}</dd>
              </div>
              <p className="text-end text-xs font-medium text-[var(--dim)]">מטבעות וירטואליים</p>
            </dl>

            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => {
                if (stake < 5) {
                  setStakeError("הסכום המינימלי הוא 5 מטבעות");
                  return;
                }
                onSubmit();
              }}
              className="shine mt-4 w-full rounded-full accent-grad py-3.5 text-lg font-black text-white shadow-lg transition hover:brightness-110 disabled:opacity-40"
            >
              {submitting ? "שולח…" : "שלח טופס"}
            </button>
            <div className="mt-1 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const text = [
                    "להמר, לא בכסף",
                    ...selections.map((s) => `${s.homeHe} נגד ${s.awayHe} — ${s.label} (${fmtOdds(s.odds)})`),
                    `סכום: ${fmtCoins(stake)} מטבעות · יחס כולל ${fmtOdds(totalOdds)}${comboPct ? ` · בונוס משולב +${comboPct}%` : ""} · זכייה אפשרית ${fmtCoins(potential)}`,
                  ].join("\n");
                  setCopied(await copyText(text));
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-black"
              >
                {copied ? <Check className="h-4 w-4 text-[var(--accent)]" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                {copied ? "הועתק!" : "העתק טופס"}
              </button>
              <button type="button" onClick={onClear} className="px-3 py-2 text-sm font-bold text-[var(--dim)]">
                נקה טופס
              </button>
            </div>
          </>
        )}

        {balance < 50 && (
          <button
            type="button"
            onClick={onRefill}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--gold-bright)] py-3 font-black text-[var(--navy)] shadow"
          >
            <Coins className="h-5 w-5" aria-hidden />
            היתרה נמוכה, מלא 1,000 מטבעות
          </button>
        )}
      </div>
    </div>
  );
}

type SlipFilter = "all" | "pending" | "won" | "lost" | "cashed";

function cashOutEstimate(slip: Slip): number | null {
  if (slip.status !== "pending") return null;
  const now = Date.now();
  if (slip.picks.some((p) => p.result === "lost")) return null;
  if (slip.picks.some((p) => p.result === "pending" && new Date(p.kickoffAt).getTime() <= now)) return null;
  const remainingProb = slip.picks
    .filter((p) => p.result === "pending")
    .reduce((acc, p) => acc / p.odds, 1);
  return Math.max(1, Math.floor(slip.potential * remainingProb * 0.9));
}

function MySlips({
  slips,
  wallet,
  checking,
  onCheck,
  onGoFixtures,
  onCashOut,
  cashingOut,
}: {
  slips: Slip[];
  wallet: Board["wallet"];
  checking: boolean;
  onCheck: () => void;
  onGoFixtures: () => void;
  onCashOut: (slipId: number) => void;
  cashingOut: boolean;
}) {
  const [filter, setFilter] = useState<SlipFilter>("all");
  const [confirmCashOut, setConfirmCashOut] = useState<number | null>(null);
  const won = slips.filter((s) => s.status === "won").length;
  const lost = slips.filter((s) => s.status === "lost").length;
  const settled = won + lost;
  const winRate = settled > 0 ? Math.round((won / settled) * 100) : 0;
  const profit = wallet.totalWon - wallet.totalStaked;
  const level = levelInfo(slips, wallet.totalWon);
  const stats = [
    { label: "יתרה", value: fmtCoins(wallet.balance), icon: Coins, color: "text-[var(--gold)]" },
    { label: "הושקע", value: fmtCoins(wallet.totalStaked), icon: Ticket, color: "text-[#1d4ed8] dark:text-[#60a5fa]" },
    { label: "זכיות", value: fmtCoins(wallet.totalWon), icon: Trophy, color: "text-[var(--accent)]" },
    {
      label: profit >= 0 ? "רווח נקי" : "הפסד נקי",
      value: `${profit >= 0 ? "+" : "−"}${fmtCoins(Math.abs(profit))}`,
      icon: TrendingUp,
      color: profit >= 0 ? "text-[var(--accent)]" : "text-red-500",
    },
  ];

  const achievements = [
    { label: "טופס ראשון", desc: "שלחת טופס", icon: Ticket, done: slips.length >= 1 },
    { label: "משולב משולש", desc: "טופס עם 3 ניחושים", icon: Sparkles, done: slips.some((s) => s.picks.length >= 3) },
    { label: "צלף תוצאות", desc: "ניחוש תוצאה מדויקת שזכה", icon: Target, done: slips.some((s) => s.picks.some((p) => p.pickLabel.startsWith("תוצאה מדויקת") && p.result === "won")) },
    { label: "יחס ענק", desc: "טופס שזכה ביחס 10 ומעלה", icon: Rocket, done: slips.some((s) => s.status === "won" && s.totalOdds >= 10) },
    { label: "שחקן קבוע", desc: "5 טפסים שנשלחו", icon: Award, done: slips.length >= 5 },
    { label: "מיליונר מטבעות", desc: "יתרה של 2,000 ומעלה", icon: Crown, done: wallet.balance >= 2000 },
    { label: "טופס זהב", desc: "טופס משולב של 4+ ניחושים שזכה", icon: Flame, done: slips.some((s) => s.status === "won" && s.picks.length >= 4) },
    { label: "חכם סיכוי כפול", desc: "ניחוש סיכוי כפול שזכה", icon: Shield, done: slips.some((s) => s.picks.some((p) => p.pickLabel.startsWith("סיכוי כפול") && p.result === "won")) },
  ];

  const chartSlips = [...slips].reverse().slice(-10);
  const chartMax = Math.max(1, ...chartSlips.map((s) => Math.max(s.stake, s.status === "won" ? s.potential : 0)));
  const visible = filter === "all" ? slips : slips.filter((s) => s.status === filter);

  return (
    <section aria-label="הטפסים שלי" className="mx-auto max-w-4xl">
      <div className="diag-stripes featured-grad mb-4 flex flex-wrap items-center gap-4 rounded-3xl px-5 py-4 text-white shadow-xl">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-[var(--gold-bright)] text-[var(--navy)] shadow-lg">
          <Medal className="h-9 w-9" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xl font-black">
            בוס · רמת {level.name}
          </p>
          <div className="mt-1.5 h-2.5 max-w-md overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuenow={Math.round(level.progress)} aria-valuemin={0} aria-valuemax={100} aria-label="התקדמות לרמה הבאה">
            <div className="h-full rounded-full bg-[var(--gold-bright)] transition-all" style={{ width: `${level.progress}%` }} />
          </div>
          <p className="mt-1 text-xs font-medium text-white/75">
            {level.next ? `הרמה הבאה: ${level.next}` : "הרמה הכי גבוהה באתר"} · {slips.length} טפסים · אחוז זכייה{" "}
            <span className="odds-num font-black">{winRate}%</span>
          </p>
        </div>
        <div className="text-center">
          <p className="text-xs font-bold text-white/70">יתרה</p>
          <p className="odds-num text-3xl font-black text-[var(--gold-bright)]">{fmtCoins(wallet.balance)}</p>
          <p className="text-xs font-bold text-white/70">מטבעות</p>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-4 gap-2 text-center">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card-in rounded-3xl bg-[var(--surface)] px-2 py-3 shadow-md">
              <Icon className={`mx-auto h-5 w-5 ${stat.color}`} aria-hidden />
              <p className="odds-num mt-1 truncate text-base font-black leading-tight sm:text-lg">{stat.value}</p>
              <p className="text-xs font-bold text-[var(--dim)]">{stat.label}</p>
            </div>
          );
        })}
      </div>

      {chartSlips.length > 1 && (
        <div className="mb-4 rounded-3xl bg-[var(--surface)] p-4 shadow-md">
          <p className="flex items-center gap-1.5 font-black">
            <BarChart3 className="h-5 w-5 text-[var(--gold)]" aria-hidden />
            הטפסים האחרונים: השקעה מול זכייה
          </p>
          <div className="mt-3 flex h-28 items-end gap-2" role="img" aria-label="גרף עמודות של השקעה וזכייה בטפסים האחרונים">
            {chartSlips.map((s) => (
              <div key={s.id} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-24 w-full items-end justify-center gap-0.5">
                  <div
                    className="w-2.5 rounded-t bg-[#3b82f6]"
                    style={{ height: `${Math.max(4, (s.stake / chartMax) * 100)}%` }}
                    title={`טופס ${s.id}: הושקע ${s.stake}`}
                  />
                  <div
                    className={`w-2.5 rounded-t ${s.status === "won" ? "bg-[var(--accent)]" : s.status === "cashed" ? "bg-[var(--gold-bright)]" : "bg-[var(--border)]"}`}
                    style={{ height: `${s.status === "won" ? Math.max(4, (s.potential / chartMax) * 100) : 4}%` }}
                    title={`טופס ${s.id}: ${s.status === "won" ? `זכייה ${s.potential}` : "בלי זכייה"}`}
                  />
                </div>
                <span className="odds-num text-[10px] font-black text-[var(--dim)]">{s.id}</span>
              </div>
            ))}
          </div>
          <p className="mt-1 flex gap-4 text-xs font-bold text-[var(--dim)]">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#3b82f6]" aria-hidden /> הושקע</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" aria-hidden /> זכייה</span>
          </p>
        </div>
      )}

      <div className="mb-4 rounded-3xl bg-[var(--surface)] p-4 shadow-md">
        <p className="flex items-center gap-1.5 font-black">
          <Award className="h-5 w-5 text-[var(--gold)]" aria-hidden />
          הישגים
          <span className="ms-auto rounded-full bg-[var(--surface2)] px-2.5 py-0.5 text-xs font-black">
            {achievements.filter((a) => a.done).length}/{achievements.length}
          </span>
        </p>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {achievements.map((a) => {
            const Icon = a.icon;
            return (
              <li
                key={a.label}
                className={`rounded-2xl px-3 py-2.5 ${a.done ? "bg-[var(--gold-bright)]/20 ring-1 ring-[var(--gold-bright)]" : "bg-[var(--surface2)] opacity-60"}`}
              >
                <p className="flex items-center gap-1.5 text-sm font-black">
                  <Icon className={`h-4 w-4 ${a.done ? "text-[var(--gold)]" : "text-[var(--dim)]"}`} aria-hidden />
                  {a.label}
                  {a.done && <Check className="ms-auto h-4 w-4 text-[var(--accent)]" aria-label="הושג" />}
                </p>
                <p className="mt-0.5 text-xs font-medium text-[var(--dim)]">{a.desc}</p>
              </li>
            );
          })}
        </ul>
      </div>

      <button
        type="button"
        onClick={onCheck}
        disabled={checking}
        className="diag-stripes header-grad mb-4 flex w-full items-center justify-center gap-2 rounded-full py-3.5 font-black text-white shadow-lg transition disabled:opacity-50"
      >
        <Trophy className="h-5 w-5 text-[var(--gold-bright)]" aria-hidden />
        {checking ? "בודק תוצאות…" : "בדוק תוצאות וסגור טפסים"}
      </button>

      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="סינון טפסים">
        {(
          [
            ["all", "כל הטפסים"],
            ["pending", "פתוחים"],
            ["won", "שזכו"],
            ["lost", "שלא זכו"],
            ["cashed", "קאש־אאוט"],
          ] as [SlipFilter, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            aria-pressed={filter === id}
            className={`rounded-full px-3.5 py-1.5 text-xs font-black transition ${
              filter === id ? "bg-[var(--accent)] text-white shadow" : "bg-[var(--surface)] shadow-sm hover:bg-[var(--surface2)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-3xl bg-[var(--surface)] px-4 py-12 text-center shadow-md">
          <p className="font-black">{slips.length === 0 ? "עוד לא שלחת טופס" : "אין טפסים בסינון הזה"}</p>
          <button
            type="button"
            onClick={onGoFixtures}
            className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2 font-black text-[var(--on-accent)]"
          >
            למשחקים
          </button>
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((slip) => {
            const estimate = cashOutEstimate(slip);
            return (
              <li
                key={slip.id}
                className={`overflow-hidden rounded-3xl bg-[var(--surface)] shadow-md ${
                  slip.status === "won" ? "ring-2 ring-[var(--gold-bright)]" : ""
                }`}
              >
                <div
                  className={`flex flex-wrap items-center gap-2 px-4 py-3 ${
                    slip.status === "won"
                      ? "diag-stripes green-grad text-white"
                      : slip.status === "lost"
                        ? "bg-red-500/10"
                        : slip.status === "cashed"
                          ? "bg-[var(--gold-bright)]/25"
                          : "bg-[var(--surface2)]"
                  }`}
                >
                  <p className="font-black">טופס {slip.id}</p>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-black ${
                      slip.status === "won"
                        ? "bg-[var(--gold-bright)] text-[var(--navy)]"
                        : slip.status === "lost"
                          ? "bg-red-500/15 text-red-500"
                          : slip.status === "cashed"
                            ? "bg-[var(--gold-bright)] text-[var(--navy)]"
                            : "bg-[var(--surface)] text-[var(--dim)]"
                    }`}
                  >
                    {slip.status === "won"
                      ? "זכה!"
                      : slip.status === "lost"
                        ? "לא זכה"
                        : slip.status === "cashed"
                          ? "נסגר בקאש־אאוט"
                          : "פתוח"}
                  </span>
                  <p className={`ms-auto text-sm font-bold ${slip.status === "won" ? "text-white/90" : "text-[var(--dim)]"}`}>
                    {fmtCoins(slip.stake)} מטבעות · יחס <span className="odds-num">{fmtOdds(slip.totalOdds)}</span> ·{" "}
                    {slip.status === "won" ? "זכית" : "זכייה אפשרית"}{" "}
                    <span className={`odds-num font-black ${slip.status === "won" ? "text-[var(--gold-bright)]" : "text-[var(--gold)]"}`}>
                      {fmtCoins(slip.potential)}
                    </span>
                  </p>
                </div>
                <ul className="space-y-1.5 p-3">
                  {slip.picks.map((pick) => (
                    <li key={pick.id} className="flex items-center gap-2 rounded-2xl bg-[var(--surface2)] px-3 py-2 text-sm">
                      {pick.result === "won" ? (
                        <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-label="ניחוש נכון" />
                      ) : pick.result === "lost" ? (
                        <X className="h-4 w-4 shrink-0 text-red-500" aria-label="ניחוש שגוי" />
                      ) : (
                        <span className="h-4 w-4 shrink-0 rounded-full border-2 border-[var(--dim)]" aria-label="ממתין לתוצאה" />
                      )}
                      <TeamBadge name={pick.homeHe} size="sm" />
                      <span className="min-w-0">
                        <span className="font-black">
                          {pick.homeHe} נגד {pick.awayHe}
                        </span>
                        <span className="block text-xs font-medium text-[var(--dim)]">
                          {COMP_LABEL[pick.competition] ?? pick.competition} · {pick.pickLabel}
                          {pick.score ? (
                            <>
                              {" "}· תוצאה <span dir="ltr" className="odds-num font-black">{pick.score}</span>
                            </>
                          ) : (
                            ` · ${dayLabel(pick.kickoffAt)} ${timeLabel(pick.kickoffAt)}`
                          )}
                        </span>
                      </span>
                      <span className="odds-num ms-auto shrink-0 font-black">{fmtOdds(pick.odds)}</span>
                    </li>
                  ))}
                </ul>
                {estimate !== null && (
                  <div className="px-3 pb-3">
                    {confirmCashOut === slip.id ? (
                      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--gold-bright)]/20 px-3 py-2.5">
                        <p className="flex-1 text-sm font-black">
                          לסגור עכשיו ולקבל <span className="odds-num">{fmtCoins(estimate)}</span> מטבעות במקום לחכות לזכייה של{" "}
                          <span className="odds-num">{fmtCoins(slip.potential)}</span>?
                        </p>
                        <button
                          type="button"
                          disabled={cashingOut}
                          onClick={() => {
                            onCashOut(slip.id);
                            setConfirmCashOut(null);
                          }}
                          className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-black text-white disabled:opacity-50"
                        >
                          {cashingOut ? "סוגר…" : "כן, סגור"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCashOut(null)}
                          className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-black"
                        >
                          ביטול
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCashOut(slip.id)}
                        className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--gold-bright)] py-2.5 font-black text-[var(--navy)] shadow transition hover:brightness-110"
                        aria-label={`קאש אאוט לטופס ${slip.id}, קבל ${fmtCoins(estimate)} מטבעות עכשיו`}
                      >
                        <Wallet className="h-5 w-5" aria-hidden />
                        קאש־אאוט: קבל <span className="odds-num">{fmtCoins(estimate)}</span> מטבעות עכשיו
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const WHEEL_COLORS = ["#149a44", "#0e2c5e", "#f5c518", "#1d4ed8", "#dc2626", "#0c7a34", "#7c3aed", "#ea580c"];

function WheelModal({
  segments,
  available,
  soundOn,
  onClose,
  onWon,
}: {
  segments: number[];
  available: boolean;
  soundOn: boolean;
  onClose: () => void;
  onWon: (amount: number) => void;
}) {
  const queryClient = useQueryClient();
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<number | null>(null);
  const [error, setError] = useState("");
  const segAngle = 360 / segments.length;
  const gradient = segments
    .map((_, i) => `${WHEEL_COLORS[i % WHEEL_COLORS.length]} ${i * segAngle}deg ${(i + 1) * segAngle}deg`)
    .join(", ");

  const spin = useMutation({
    mutationFn: () => api.spinWheel({}),
    onSuccess: (res) => {
      const center = res.segmentIndex * segAngle + segAngle / 2;
      setRotation(360 * 6 - center);
      setTimeout(() => {
        setSpinning(false);
        setResult(res.amount);
        if (soundOn) popSound(true);
        onWon(res.amount);
        queryClient.invalidateQueries({ queryKey: ["board"] });
      }, 4800);
    },
    onError: (e) => {
      setSpinning(false);
      setError(e instanceof Error ? e.message : "הסיבוב נכשל, נסה שוב");
    },
  });

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="גלגל המזל היומי"
    >
      <div className="sheet-up relative w-full max-w-sm overflow-hidden rounded-3xl bg-[var(--surface)] shadow-2xl">
        <div className="hero-photo relative" style={{ backgroundImage: `url(${stadiumImg})` }}>
          <div className="hero-shade px-5 pb-3 pt-4 text-center text-white">
            <h2 className="flex items-center justify-center gap-2 text-2xl font-black">
              <Dices className="h-7 w-7 text-[var(--gold-bright)]" aria-hidden />
              גלגל המזל של בוס
            </h2>
            <p className="mt-1 text-sm font-bold text-white/80">סיבוב חינם אחד בכל יום · עד 250 מטבעות</p>
          </div>
          <button
            type="button"
            aria-label="סגור גלגל מזל"
            onClick={onClose}
            className="absolute end-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-black/40 text-white"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="relative px-5 pb-6 pt-5 text-center">
          {result !== null && <Confetti />}
          <div className="relative mx-auto h-64 w-64">
            <span
              aria-hidden
              className="absolute -top-1 left-1/2 z-10 h-0 w-0 -translate-x-1/2 border-x-[14px] border-t-[22px] border-x-transparent border-t-[var(--gold-bright)] drop-shadow"
            />
            <div
              className="wheel-spin relative h-full w-full rounded-full shadow-2xl ring-8 ring-[var(--navy)]"
              style={{
                background: `conic-gradient(from ${-segAngle / 2}deg, ${gradient})`,
                transform: `rotate(${rotation}deg)`,
              }}
              role="img"
              aria-label={`גלגל עם פרסים: ${segments.join(", ")} מטבעות`}
            >
              {segments.map((amount, i) => (
                <span
                  key={i}
                  aria-hidden
                  className="odds-num absolute left-1/2 top-1/2 text-lg font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]"
                  style={{
                    transform: `translate(-50%, -50%) rotate(${i * segAngle}deg) translateY(-96px)`,
                  }}
                >
                  {amount}
                </span>
              ))}
              <span className="absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[var(--gold-bright)] shadow-lg ring-4 ring-white">
                <Coins className="h-8 w-8 text-[var(--navy)]" aria-hidden />
              </span>
            </div>
          </div>

          {result !== null ? (
            <>
              <p className="coin-bounce mt-5 text-3xl font-black text-[var(--gold)]">
                +{fmtCoins(result)} מטבעות!
              </p>
              <p className="mt-1 text-sm font-bold text-[var(--dim)]">המטבעות כבר ביתרה. הגלגל חוזר מחר.</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 w-full rounded-full accent-grad py-3.5 text-lg font-black text-white shadow-lg"
              >
                יאללה, לטופס
              </button>
            </>
          ) : available || spinning ? (
            <>
              <button
                type="button"
                disabled={spinning || spin.isPending}
                onClick={() => {
                  setError("");
                  setSpinning(true);
                  if (soundOn) popSound();
                  spin.mutate();
                }}
                className="shine mt-5 w-full rounded-full bg-[var(--gold-bright)] py-3.5 text-lg font-black text-[var(--navy)] shadow-lg transition hover:brightness-110 disabled:opacity-60"
              >
                {spinning ? "הגלגל מסתובב…" : "סובב את הגלגל"}
              </button>
              {error && <p className="mt-2 text-sm font-bold text-red-500">{error}</p>}
            </>
          ) : (
            <>
              <p className="mt-5 font-black">כבר סובבת היום, בוס</p>
              <p className="mt-1 text-sm font-bold text-[var(--dim)]">הגלגל מתאפס בחצות. בינתיים — טופס חכם?</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 w-full rounded-full bg-[var(--surface2)] py-3 font-black"
              >
                סגור
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function StandingsView({
  standings,
  refreshing,
  asOf,
  onRefresh,
  onTeam,
}: {
  standings: Standing[];
  refreshing: boolean;
  asOf: string | null;
  onRefresh: () => void;
  onTeam: (team: string, comp: Competition) => void;
}) {
  const tables: { id: "ligat-haal" | "england"; label: string; relegation: number }[] = [
    { id: "ligat-haal", label: "ליגת העל", relegation: 2 },
    { id: "england", label: "פרמייר ליג אנגליה", relegation: 3 },
  ];
  return (
    <section aria-label="טבלאות ליגה" className="mx-auto max-w-6xl">
      <div
        className="hero-photo relative mb-4 overflow-hidden rounded-3xl text-white shadow-xl"
        style={{ backgroundImage: `url(${stadiumImg})` }}
      >
        <div className="hero-shade flex flex-wrap items-center gap-3 px-5 py-5">
          <span className="floaty grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[var(--gold-bright)] text-[var(--navy)] shadow-lg">
            <ListOrdered className="h-8 w-8" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-black">טבלאות הליגה</h1>
            <p className="text-sm font-bold text-white/80">
              מי למעלה, מי נלחם על החיים — לחץ על קבוצה כדי לראות את המשחקים שלה
              {asOf &&
                ` · עודכן ${new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(asOf))}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 rounded-full bg-white px-4 py-2.5 font-black text-[var(--navy)] shadow-lg transition hover:brightness-110 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
            {refreshing ? "מעדכן…" : "רענן טבלאות"}
          </button>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {tables.map((table) => {
          const rows = standings.filter((s) => s.competition === table.id);
          return (
            <div key={table.id} className="overflow-hidden rounded-3xl bg-[var(--surface)] shadow-md">
              <p className="diag-stripes header-grad flex items-center gap-2 px-4 py-3 font-black text-white">
                {table.id === "ligat-haal" ? (
                  <Trophy className="h-5 w-5 text-[var(--gold-bright)]" aria-hidden />
                ) : (
                  <Globe2 className="h-5 w-5 text-[var(--gold-bright)]" aria-hidden />
                )}
                {table.label}
                {rows.length > 0 && (
                  <span className="ms-auto text-xs font-bold text-white/70">{rows.length} קבוצות</span>
                )}
              </p>
              {rows.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <p className="font-black">{refreshing ? "טוען את הטבלה מהרשת…" : "הטבלה עוד לא נטענה"}</p>
                  {!refreshing && (
                    <button
                      type="button"
                      onClick={onRefresh}
                      className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2 font-black text-[var(--on-accent)]"
                    >
                      טען טבלה
                    </button>
                  )}
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[var(--surface2)] text-xs font-black text-[var(--dim)]">
                      <th scope="col" className="px-2 py-2 text-start">#</th>
                      <th scope="col" className="px-1 py-2 text-start">קבוצה</th>
                      <th scope="col" className="px-1 py-2">מש׳</th>
                      <th scope="col" className="hidden px-1 py-2 min-[420px]:table-cell">נ׳</th>
                      <th scope="col" className="hidden px-1 py-2 min-[420px]:table-cell">ת׳</th>
                      <th scope="col" className="hidden px-1 py-2 min-[420px]:table-cell">ה׳</th>
                      <th scope="col" className="px-1 py-2">הפרש</th>
                      <th scope="col" className="px-2 py-2">נק׳</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, i) => {
                      const diff = row.goalsFor - row.goalsAgainst;
                      const isHapoel = row.teamHe.includes("הפועל פתח תקווה");
                      const zone =
                        i === 0
                          ? "border-s-4 border-s-[var(--gold-bright)]"
                          : i < 4
                            ? "border-s-4 border-s-[var(--accent)]"
                            : i >= rows.length - table.relegation
                              ? "border-s-4 border-s-red-500"
                              : "border-s-4 border-s-transparent";
                      return (
                        <tr
                          key={`${row.competition}-${row.teamEn}`}
                          className={`${zone} ${isHapoel ? "bg-[var(--gold-bright)]/20 font-black" : i % 2 ? "bg-[var(--surface2)]/50" : ""}`}
                        >
                          <td className="odds-num px-2 py-2 font-black">{row.position}</td>
                          <td className="px-1 py-1.5">
                            <button
                              type="button"
                              onClick={() => onTeam(row.teamHe, table.id)}
                              aria-label={`המשחקים של ${row.teamHe}`}
                              className="flex items-center gap-2 text-start font-bold hover:text-[var(--accent2)] dark:hover:text-[var(--accent)]"
                            >
                              <TeamBadge name={row.teamHe} size="sm" />
                              <span className="leading-tight">
                                {row.teamHe}
                                {isHapoel && (
                                  <span className="ms-1 rounded-full bg-[var(--gold-bright)] px-1.5 py-0.5 text-[10px] font-black text-[var(--navy)]">
                                    של בוס
                                  </span>
                                )}
                              </span>
                            </button>
                          </td>
                          <td className="odds-num px-1 py-2 text-center">{row.played}</td>
                          <td className="odds-num hidden px-1 py-2 text-center min-[420px]:table-cell">{row.won}</td>
                          <td className="odds-num hidden px-1 py-2 text-center min-[420px]:table-cell">{row.drawn}</td>
                          <td className="odds-num hidden px-1 py-2 text-center min-[420px]:table-cell">{row.lost}</td>
                          <td className="odds-num px-1 py-2 text-center" dir="ltr">
                            {diff > 0 ? `+${diff}` : diff}
                          </td>
                          <td className="odds-num px-2 py-2 text-center text-base font-black">{row.points}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-[var(--dim)]">
        <span className="flex items-center gap-1">
          <span className="h-3 w-1.5 rounded bg-[var(--gold-bright)]" aria-hidden /> מקום ראשון
        </span>
        <span className="flex items-center gap-1">
          <span className="h-3 w-1.5 rounded bg-[var(--accent)]" aria-hidden /> צמרת
        </span>
        <span className="flex items-center gap-1">
          <span className="h-3 w-1.5 rounded bg-red-500" aria-hidden /> סכנת ירידה
        </span>
      </p>
    </section>
  );
}
