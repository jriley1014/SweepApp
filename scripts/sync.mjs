// SWEEP sync: pulls scores, schedules, and betting lines from ESPN's public scoreboard
// and writes one data file per league (data/<league>.js) in the shape the app reads.
//
// Usage:  node scripts/sync.mjs            (all leagues)
//         node scripts/sync.mjs NFL NBA    (only the listed leagues)
// Needs Node 18+ (built-in fetch). No API key and no npm packages.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "data");
const ESPN = "https://site.api.espn.com/apis/site/v2/sports";

// key -> ESPN path, global name the app reads, and where the season starts (MMDD).
const LEAGUES = {
  NFL:  { path: "football/nfl",                  global: "SWEEP_NFL",  start: "0901", seasonIsStartYear: true },
  NBA:  { path: "basketball/nba",                global: "SWEEP_NBA",  start: "1001", seasonIsStartYear: true },
  NHL:  { path: "hockey/nhl",                    global: "SWEEP_NHL",  start: "1001", seasonIsStartYear: true },
  MLB:  { path: "baseball/mlb",                  global: "SWEEP_MLB",  start: "0301", seasonIsStartYear: false },
  CFB:  { path: "football/college-football",     global: "SWEEP_CFB",  start: "0801", seasonIsStartYear: true, groups: "80" },
  CBB:  { path: "basketball/mens-college-basketball", global: "SWEEP_CBB", start: "1001", seasonIsStartYear: true, groups: "50" }
};

// NFL divisions by ESPN abbreviation, so standings group correctly even if a file is rebuilt from scratch.
const NFL_DIVISIONS = {
  BUF: "AFC East", MIA: "AFC East", NE: "AFC East", NYJ: "AFC East",
  BAL: "AFC North", CIN: "AFC North", CLE: "AFC North", PIT: "AFC North",
  HOU: "AFC South", IND: "AFC South", JAX: "AFC South", TEN: "AFC South",
  DEN: "AFC West", KC: "AFC West", LV: "AFC West", LAC: "AFC West",
  DAL: "NFC East", NYG: "NFC East", PHI: "NFC East", WSH: "NFC East",
  CHI: "NFC North", DET: "NFC North", GB: "NFC North", MIN: "NFC North",
  ATL: "NFC South", CAR: "NFC South", NO: "NFC South", TB: "NFC South",
  ARI: "NFC West", LAR: "NFC West", SF: "NFC West", SEA: "NFC West"
};

// ---- Dates ----
const etParts = (date) => {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day };
};
const ymd = (y, m, d) => `${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}`;
const addDays = (y, m, d, n) => {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
// "Sat 12/26 4:30 PM" in Eastern time, matching the format the app parses.
function whenLabel(iso) {
  const date = new Date(iso);
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(date);
  const { m, d } = etParts(date);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(date);
  return `${wd} ${m}/${d} ${time}`;
}
function seasonYear(cfg, now) {
  const e = etParts(now);
  if (!cfg.seasonIsStartYear) return e.y;                  // MLB: calendar year
  return e.m >= 7 ? e.y : e.y - 1;                         // fall/winter leagues
}

// ---- Fetch ----
async function getJSON(url) {
  const res = await fetch(url, { headers: { "user-agent": "sweep-sync/1.0" } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
}
// ESPN's scoreboard accepts one day per request (ranges return 400), so fetch day by day,
// a few at a time. Days that fail are skipped and reported, not fatal.
async function fetchDays(cfg, from, to, concurrency = 6) {
  const days = [];
  for (let cur = from; ; cur = addDays(cur.y, cur.m, cur.d, 1)) {
    days.push(cur);
    if (cur.y === to.y && cur.m === to.m && cur.d === to.d) break;
  }
  const events = new Map();
  let skipped = 0;
  for (let i = 0; i < days.length; i += concurrency) {
    await Promise.all(days.slice(i, i + concurrency).map(async day => {
      const groups = cfg.groups ? `&groups=${cfg.groups}` : "";
      try {
        const data = await getJSON(`${ESPN}/${cfg.path}/scoreboard?dates=${ymd(day.y, day.m, day.d)}${groups}`);
        for (const ev of data.events || []) events.set(String(ev.id), ev);
      } catch (err) {
        skipped++;
      }
    }));
  }
  if (skipped) console.warn(`  ${skipped} day request(s) failed and were skipped`);
  return [...events.values()];
}

// Offseason: when nothing is scheduled in the window, look ahead for the next regular-season game.
async function findNextGame(cfg, from, maxDays = 200) {
  for (let offset = 0; offset < maxDays; offset += 8) {
    const days = [];
    for (let k = offset; k < offset + 8 && k < maxDays; k++) days.push(addDays(from.y, from.m, from.d, k));
    const found = await Promise.all(days.map(async day => {
      try {
        const data = await getJSON(`${ESPN}/${cfg.path}/scoreboard?dates=${ymd(day.y, day.m, day.d)}${cfg.groups ? `&groups=${cfg.groups}` : ""}`);
        return (data.events || []).filter(ev => ev.season && ev.season.type === 2 && (ev.competitions || [])[0]).sort((a, b) => (a.date > b.date ? 1 : -1))[0] || null;
      } catch (err) {
        return null;
      }
    }));
    const ev = found.filter(Boolean).sort((a, b) => (a.date > b.date ? 1 : -1))[0];
    if (ev) {
      const comp = ev.competitions[0];
      const side = h => (comp.competitors || []).find(c => c.homeAway === h);
      return { date: ev.date, away: side("away").team.abbreviation, home: side("home").team.abbreviation };
    }
  }
  return null;
}

// ---- Convert ----
const toNum = s => (s === undefined || s === null || s === "" ? null : Number(s));
function convert(key, cfg, events, previous) {
  const teams = {};
  const games = [];
  const prevTeams = (previous && previous.teams) || {};
  for (const ev of events) {
    const comp = (ev.competitions || [])[0];
    if (!comp) continue;
    const byside = {};
    for (const c of comp.competitors || []) {
      const t = c.team || {};
      const abbr = t.abbreviation;
      // AL and NL are the All-Star game sides, not real teams: leave them out.
      if (!abbr || ["AL", "NL"].includes(abbr)) continue;
      // Match the old entry by abbreviation, or by name when ESPN changed the abbreviation.
      const byName = Object.values(prevTeams).find(p => p.name === (t.shortDisplayName || t.name));
      const prev = prevTeams[abbr] || byName || {};
      teams[abbr] = {
        id: t.id ? String(t.id) : undefined,
        name: t.shortDisplayName || t.name || abbr,
        color: t.color ? `#${t.color}` : (prev.color || "#555555"),
        alt: t.alternateColor ? `#${t.alternateColor}` : (prev.alt || "#333333"),
        // ESPN's logo URL for every league (the logos folder is not in the repo).
        logo: t.logo || prev.logo || null,
        division: prev.division || (key === "NFL" ? NFL_DIVISIONS[abbr] : "") || ""
      };
      byside[c.homeAway] = { abbr, score: toNum(c.score) };
    }
    // Playoff games keep their place on the schedule even while a team is still TBD (as the CFB hub does).
    const noteText = [ev.name || "", ...((comp.notes || ev.notes || []).map(n => n.headline || ""))].join(" ");
    const isPlayoff = key === "CFB" && /playoff|\bCFP\b/i.test(noteText);
    if (!byside.home || !byside.away) {
      if (!isPlayoff) continue;
      for (const h of ["home", "away"]) {
        if (!byside[h]) byside[h] = { abbr: "TBD", score: null };
      }
      teams.TBD = teams.TBD || { name: "TBD", color: "#555555", alt: "#333333", logo: null, division: "" };
    }
    // ESPN lists the London Lions (not an NBA team) in some preseason games; skip them.
    if (key === "NBA" && [byside.home.abbr, byside.away.abbr].includes("LON")) continue;
    const status = (ev.status && ev.status.type) || {};
    const oddsLine = (comp.odds || [])[0];
    const season = (ev.season || {});
    games.push({
      id: String(ev.id),
      week: (ev.week && ev.week.number) || null,
      type: season.type === 3 ? "POST" : "REG",
      playoff: isPlayoff || undefined,
      when: whenLabel(ev.date),
      away: byside.away.abbr,
      home: byside.home.abbr,
      awayScore: status.completed || status.state === "in" ? byside.away.score : null,
      homeScore: status.completed || status.state === "in" ? byside.home.score : null,
      spread: oddsLine && oddsLine.spread != null ? Math.abs(oddsLine.spread) : null,
      line: oddsLine && oddsLine.details ? oddsLine.details : null,
      status: status.completed ? "final" : status.state === "in" ? "live" : "scheduled",
      liveDetail: status.state === "in" ? (status.shortDetail || "") : undefined
    });
  }
  games.sort((a, b) => (a.when > b.when ? 1 : -1));
  return { teams, games };
}

// College leagues: ESPN's team page says whether a team is in the top division (FBS for football,
// Division I for basketball) and its conference, e.g. standingSummary "3rd in SEC". Results are kept
// in the file, so only new or changed teams are fetched.
async function enrichCollege(cfg, teams, prevTeams) {
  if (!cfg.groups) return;
  const todo = [];
  for (const [abbr, t] of Object.entries(teams)) {
    const p = prevTeams[abbr];
    if (p && p.id === t.id && p.conf !== undefined) { t.conf = p.conf; t.d1 = p.d1; continue; }
    if (t.id) todo.push([abbr, t]);
  }
  let failed = 0;
  for (let i = 0; i < todo.length; i += 8) {
    await Promise.all(todo.slice(i, i + 8).map(async ([abbr, t]) => {
      try {
        const data = await getJSON(`${ESPN}/${cfg.path}/teams/${t.id}`);
        const team = data.team || {};
        t.d1 = !!(team.groups && team.groups.parent && String(team.groups.parent.id) === cfg.groups);
        const m = /\bin (.+)$/.exec(team.standingSummary || "");
        t.conf = m ? m[1] : "Independent";
      } catch (err) {
        failed++;
      }
    }));
  }
  if (failed) console.warn(`  ${failed} team page(s) failed; they will be retried next sync`);
}

// Every college team from ESPN's team list, so each school has its logo and colors even without a game in the window.
async function addCollegeTeams(cfg, teams) {
  if (!cfg.groups) return;
  try {
    const data = await getJSON(`${ESPN}/${cfg.path}/teams?limit=1000`);
    const rows = (data.sports || []).flatMap(s => (s.leagues || []).flatMap(l => l.teams || []));
    for (const row of rows) {
      const t = row.team || {};
      const abbr = t.abbreviation;
      if (!abbr) continue;
      // Same ESPN logo address the other schools use, when the list leaves the logo out.
      const logo = (t.logos && t.logos[0] && t.logos[0].href) || (t.id ? `https://a.espncdn.com/i/teamlogos/ncaa/500/${t.id}.png` : null);
      if (teams[abbr]) { if (!teams[abbr].logo && logo) teams[abbr].logo = logo; continue; }
      teams[abbr] = {
        id: t.id ? String(t.id) : undefined,
        name: t.shortDisplayName || t.name || abbr,
        color: t.color ? `#${t.color}` : "#555555",
        alt: t.alternateColor ? `#${t.alternateColor}` : "#333333",
        logo,
        division: "",
        conf: "",
        d1: false
      };
    }
  } catch (err) {
    console.warn(`  full college team list failed: ${err.message}`);
  }
}

// ---- Write ----
const nowET = () => {
  const d = new Date();
  const p = etParts(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(d);
  return `${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][p.m - 1]} ${p.d}, ${p.y} ${time} ET`;
};
async function readPrevious(global) {
  try {
    const src = await readFile(join(OUT_DIR, `${global.replace("SWEEP_", "").toLowerCase()}.js`), "utf8");
    const json = src.slice(src.indexOf("=") + 1).trim().replace(/;$/, "");
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
}

// full: the whole season so far (run once a day).
// recent: only the last 3 days and the next 7 (run every 15 minutes). Older games are kept from the file.
async function syncLeague(key, mode) {
  const cfg = LEAGUES[key];
  const now = new Date();
  const e = etParts(now);
  const season = seasonYear(cfg, now);
  const previous = await readPrevious(cfg.global);
  const from = mode === "full" || !previous
    ? { y: season, m: +cfg.start.slice(0, 2), d: +cfg.start.slice(2) }
    : addDays(e.y, e.m, e.d, -3);
  const to = addDays(e.y, e.m, e.d, mode === "full" || !previous ? 14 : 7);
  const events = await fetchDays(cfg, from, to);
  const fresh = convert(key, cfg, events, previous);

  // Merge: keep older games from the previous file, replace anything in the fetched window.
  const games = new Map();
  if (previous && mode !== "full") {
    for (const g of previous.games || []) games.set(String(g.id), g);
  }
  for (const g of fresh.games) games.set(String(g.id), g);
  const sortedGames = [...games.values()].sort((a, b) => (a.when > b.when ? 1 : -1));
  // Only keep teams that appear in games, preferring the fresh entry (ESPN abbreviations win over old ones).
  const teams = {};
  const prevTeams = (previous && previous.teams) || {};
  for (const g of sortedGames) {
    for (const a of [g.away, g.home]) {
      if (teams[a]) continue;
      teams[a] = fresh.teams[a] || prevTeams[a] || { name: a, color: "#555555", alt: "#333333", logo: null, division: "" };
    }
  }
  await enrichCollege(cfg, teams, prevTeams);
  await addCollegeTeams(cfg, teams);
  const out = { asOf: nowET(), season, teams, games: sortedGames };
  // Nothing scheduled in the next two weeks: show the next regular-season game (kept between runs).
  const nowMs = Date.now();
  const upcoming = events.some(ev => new Date(ev.date).getTime() > nowMs);
  if (!upcoming && mode === "full") {
    const next = await findNextGame(cfg, addDays(e.y, e.m, e.d, 15));
    out.next = next;
  } else if (previous && previous.next) {
    out.next = previous.next;
  }
  await mkdir(OUT_DIR, { recursive: true });
  const file = join(OUT_DIR, `${key.toLowerCase()}.js`);
  await writeFile(file, `window.${cfg.global} = ${JSON.stringify(out)};\n`);
  const final = sortedGames.filter(g => g.status === "final").length;
  console.log(`${key} (${mode}): ${sortedGames.length} games (${final} final), ${Object.keys(teams).length} teams -> ${file}`);
}

const args = process.argv.slice(2);
const mode = args.includes("--recent") ? "recent" : "full";
const want = args.filter(a => !a.startsWith("--")).map(s => s.toUpperCase());
const keys = want.length ? want : Object.keys(LEAGUES);
let failed = 0;
for (const key of keys) {
  if (!LEAGUES[key]) { console.error(`Unknown league ${key}`); failed++; continue; }
  try { await syncLeague(key, mode); }
  catch (err) { failed++; console.error(`${key} failed: ${err.message}`); }
}
process.exit(failed ? 1 : 0);
