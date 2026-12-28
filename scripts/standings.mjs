// Pulls ESPN's playoff clinch codes for each league into data/standings.js.
// z = clinched division, x = clinched playoff berth, e = eliminated. Teams without a code are left out.
// A league that can't be read is skipped and keeps its previous entries.
import { writeFile, readFile } from "node:fs/promises";

const OUT = new URL("../data/standings.js", import.meta.url);
const SOURCES = {
  NFL: "football/nfl",
  NBA: "basketball/nba",
  NHL: "hockey/nhl",
  MLB: "baseball/mlb",
  CFB: "football/college-football",
  CBB: "basketball/mens-college-basketball",
};

// ESPN nests conferences and divisions; walk every node and collect entries that carry a clincher stat.
function collect(node, out) {
  if (node && node.standings && Array.isArray(node.standings.entries)) {
    for (const entry of node.standings.entries) {
      const abbr = entry.team && entry.team.abbreviation;
      const stat = (entry.stats || []).find(s => s.name === "clincher");
      const code = stat && stat.displayValue;
      if (abbr && code) out[abbr] = code;
    }
  }
  (node && node.children || []).forEach(child => collect(child, out));
  return out;
}

let previous = {};
try {
  const text = await readFile(OUT, "utf8");
  previous = JSON.parse(text.replace(/^[^{]*/, "").replace(/;\s*$/, "")).leagues || {};
} catch { previous = {}; }

const leagues = { ...previous };
for (const [key, path] of Object.entries(SOURCES)) {
  try {
    const res = await fetch(`https://site.api.espn.com/apis/v2/sports/${path}/standings`, { headers: { "User-Agent": "SWEEP sports app (github.io)" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    leagues[key] = collect(await res.json(), {});
    console.log(`Standings ${key}: ${Object.keys(leagues[key]).length} clinch codes`);
  } catch (err) {
    console.warn(`Standings ${key} skipped: ${err.message}`);
  }
}
const body = `// Written by scripts/standings.mjs. Clinch codes only.\nwindow.SWEEP_CLINCH = ${JSON.stringify({ updated: new Date().toISOString().slice(0, 16) + "Z", leagues }, null, 2)};\n`;
await writeFile(OUT, body);
