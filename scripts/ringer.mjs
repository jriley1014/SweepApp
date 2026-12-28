// Pulls sports headlines and links from The Ringer's RSS feed into data/ringer.js.
// Stores only the headline, link and date (no article text). If the feed can't be read,
// the existing file is left as it is.
import { writeFile, readFile } from "node:fs/promises";

const FEED = "https://www.theringer.com/rss/index.xml";
const OUT = new URL("../data/ringer.js", import.meta.url);
const SPORTS = /\b(nfl|nba|nhl|mlb|wnba|mls|college|cfb|cbb|football|basketball|hockey|baseball|golf|playoff|season|super bowl|march madness|world cup|soccer|draft|finals|bowl|sports?)\b/i;

const decode = s => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&#8216;|&#8217;/g, "'").replace(/&#8220;|&#8221;/g, '"').replace(/&#8211;|&#8212;/g, "-")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
const field = (block, tag) => {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m ? decode(m[1]) : "";
};

try {
  const res = await fetch(FEED, { headers: { "User-Agent": "SWEEP sports app (github.io)" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const items = (xml.match(/<item>[\s\S]*?<\/item>/g) || [])
    .map(b => ({ title: field(b, "title"), url: field(b, "link"), date: new Date(field(b, "pubDate")).toISOString().slice(0, 10) }))
    .filter(i => i.title && i.url && !Number.isNaN(new Date(i.date).getTime()) && SPORTS.test(i.title))
    .slice(0, 8);
  const body = `// Written by scripts/ringer.mjs. Headlines and links only.\nwindow.SWEEP_RINGER = ${JSON.stringify({ updated: new Date().toISOString().slice(0, 16) + "Z", items }, null, 2)};\n`;
  await writeFile(OUT, body);
  console.log(`Ringer: ${items.length} sports headlines`);
} catch (err) {
  console.warn(`Ringer feed skipped: ${err.message}`);
  await readFile(OUT).catch(() => writeFile(OUT, "window.SWEEP_RINGER = { updated: null, items: [] };\n"));
}
