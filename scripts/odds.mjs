// Championship (outright) odds from FanDuel via The Odds API, top 10 per league, into data/odds.js.
// Needs the ODDS_API_KEY environment variable (set from a GitHub secret). Without it, or on any error,
// the script keeps the existing data file and exits cleanly.
import { writeFile, readFile } from "node:fs/promises";

const OUT = new URL("../data/odds.js", import.meta.url);
const KEY = process.env.ODDS_API_KEY;
const BASE = "https://api.the-odds-api.com/v4";
// League prefix in The Odds API, and a pattern that picks its championship outright market.
const LEAGUES = {
  NFL: { prefix: "americanfootball_nfl", want: /super_bowl|winner/ },
  CFB: { prefix: "americanfootball_ncaaf", want: /championship|winner/ },
  NBA: { prefix: "basketball_nba", want: /championship|winner/ },
  CBB: { prefix: "basketball_ncaab", want: /championship|winner/ },
  NHL: { prefix: "icehockey_nhl", want: /championship|winner|stanley/ },
  MLB: { prefix: "baseball_mlb", want: /world_series|winner/ },
};

if (!KEY) {
  console.warn("ODDS_API_KEY is not set; odds not updated.");
  process.exit(0);
}

// American odds to implied probability (0-1). Works for both + and - prices.
function impliedProb(price) {
  return price < 0 ? -price / (-price + 100) : 100 / (price + 100);
}

async function getJSON(path) {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${BASE}${path}${sep}apiKey=${encodeURIComponent(KEY)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path.split("?")[0]}`);
  return res.json();
}

let previous = {};
try {
  const text = await readFile(OUT, "utf8");
  previous = JSON.parse(text.replace(/^[^{]*/, "").replace(/;\s*$/, "")).leagues || {};
} catch { previous = {}; }

const leagues = { ...previous };
const sports = await getJSON("/sports").catch(err => { console.warn(`Odds sports list skipped: ${err.message}`); return null; });

if (sports) for (const [key, cfg] of Object.entries(LEAGUES)) {
  try {
    const pick = sports.find(s => s.active && s.has_outrights && s.key.startsWith(cfg.prefix) && cfg.want.test(s.key));
    if (!pick) throw new Error("no active championship market listed");
    const data = await getJSON(`/sports/${pick.key}/odds?regions=us,us2&markets=outrights&oddsFormat=american`);
    const fd = (data.bookmakers || []).find(b => b.key === "fanduel");
    const market = fd && fd.markets && fd.markets.find(m => m.key === "outrights");
    if (!market) {
      const seen = (data.bookmakers || []).map(b => `${b.key}:${(b.markets || []).map(m => m.key).join("/")}`).join(", ") || "none";
      throw new Error(`no FanDuel outrights line (bookmakers returned: ${seen})`);
    }
    const outcomes = market.outcomes
      .map(o => ({ name: o.name, price: o.price }))
      .sort((a, b) => impliedProb(b.price) - impliedProb(a.price))  // most likely first
      .slice(0, 10);
    leagues[key] = { title: pick.title, updated: fd.last_update || null, outcomes };
    console.log(`Odds ${key}: ${outcomes.length} teams from ${pick.key}`);
  } catch (err) {
    console.warn(`Odds ${key} skipped: ${err.message}`);
  }
}

const body = `// Written by scripts/odds.mjs. FanDuel championship odds, top 10 per league.\nwindow.SWEEP_ODDS = ${JSON.stringify({ updated: new Date().toISOString().slice(0, 16) + "Z", leagues }, null, 2)};\n`;
await writeFile(OUT, body);
