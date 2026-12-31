(function () {
  const $ = id => document.getElementById(id);
  const D = window.SWEEP_DIGEST;
  const EV = window.SWEEP_EVENTS || [];
  const PREFS_KEY = "sweep.prefs";

  // ---- Leagues. Each one reads its own data file (window.SWEEP_<KEY>), if it has one. ----
  // Data shape (same for every league): { asOf, season, teams: {ABBR: {name, color, alt, logo, division}},
  //   games: [{id, week, type, when, away, home, awayScore, homeScore, spread}] }
  // "when" uses the format "Sat 12/26 4:30 PM" (ET).
  const LEAGUES = [
    { key: "NFL",  name: "NFL",        color: "#013369", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png", src: "SWEEP_NFL" },
    { key: "NBA",  name: "NBA",        color: "#c9082a", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nba.png", src: "SWEEP_NBA" },
    { key: "NHL",  name: "NHL",        color: "#111111", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nhl.png", src: "SWEEP_NHL" },
    { key: "MLB",  name: "MLB",        color: "#002d72", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/mlb.png", src: "SWEEP_MLB", calendarYear: true },
    { key: "CFB",  name: "College Football", color: "#1d428a", logo: "icons/ncaa-football.png", src: "SWEEP_CFB", college: true },
    { key: "CBB",  name: "College Basketball", color: "#7a1f3d", logo: "icons/ncaa-basketball.png", src: "SWEEP_CBB", college: true },
    { key: "GOLF", name: "PGA",        color: "#2f6b3a", logo: "icons/pga-tour.webp", src: "SWEEP_GOLF" }
  ];
  const LG = {};
  // Data files load last, so each league starts empty and is filled in once the page has loaded.
  LEAGUES.forEach(L => {
    L.data = { asOf: null, season: null, teams: {}, games: [] };
    L.hasData = false;
    LG[L.key] = L;
  });
  function loadLeagueData() {
    LEAGUES.forEach(L => {
      const d = window[L.src];
      L.data = d && Array.isArray(d.games) ? d : { asOf: null, season: null, teams: {}, games: [] };
      L.hasData = L.data.games.length > 0;
    });
  }
  const leagueOf = key => LG[key];

  // ---- Preferences (one viewer's browser) ----
  // How often each league shows in Sweeps: every day, big moments only, or season outlook only.
  const FREQS = ["daily", "big", "outlook"];
  const FREQ_NAMES = { daily: "Daily", big: "Big moments", outlook: "Outlook" };
  const FREQ_BROOMS = { daily: 3, big: 2, outlook: 1 };
  const FREQ_INFO = [
    ["daily", "Every day", "Every result and news item for the league, as it happens."],
    ["big", "Big moments", "Only the headline turns: playoff spots clinched or lost, title races, and milestones."],
    ["outlook", "Outlook", "Where the season is heading and who is favored. No game recaps."]
  ];
  function freqFor(lg) { return prefs.freq[lg] || "daily"; }
  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY));
      if (p && typeof p === "object") {
        const teams = (Array.isArray(p.teams) ? p.teams : []).map(t => (t.includes(":") ? t : "NFL:" + t));
        const start = ["digest", "scores", "calendar"].includes(p.start) ? p.start : "digest";
        const freq = {};
        if (p.freq && typeof p.freq === "object") for (const k of Object.keys(p.freq)) if (FREQS.includes(p.freq[k])) freq[k] = p.freq[k];
        return { teams, hidden: Array.isArray(p.hidden) ? p.hidden : [], order: Array.isArray(p.order) ? p.order : [], start, freq };
      }
    } catch (e) { /* unavailable or corrupt */ }
    return { teams: [], hidden: [], order: [], start: "digest", freq: {} };
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ }
  }
  const prefs = loadPrefs();
  const leagueShown = key => !prefs.hidden.includes(key);
  // Leagues in the viewer's chosen order. Leagues not yet ordered keep their default place at the end.
  function leagues() {
    const saved = prefs.order;
    const rank = k => { const i = saved.indexOf(k); return i >= 0 ? i : 1000 + LEAGUES.findIndex(L => L.key === k); };
    return LEAGUES.slice().sort((a, b) => rank(a.key) - rank(b.key));
  }
  // Swap a shown league with its shown neighbour (dir -1 = earlier, +1 = later). Hidden leagues keep their places.
  function moveLeague(k, dir) {
    const shown = leagues().map(L => L.key).filter(leagueShown);
    const i = shown.indexOf(k), j = i + dir;
    if (i < 0 || j < 0 || j >= shown.length) return;
    const full = leagues().map(L => L.key);
    const a = full.indexOf(shown[i]), b = full.indexOf(shown[j]);
    [full[a], full[b]] = [full[b], full[a]];
    prefs.order = full;
    savePrefs();
  }
  const POWER = ["ACC", "Big 12", "Big East", "Big Ten", "SEC", "Pac-12"];
  const isPower = (L, a) => POWER.includes((L.data.teams[a] || {}).conf);
  // College basketball shows only power conferences, except during March Madness (mid-March to early April).
  const marchMadness = () => { const md = todayStr().slice(5); return md >= "03-13" && md <= "04-10"; };
  const cbbLimited = L => L.key === "CBB" && !marchMadness();
  const gameVisible = (L, g) => !cbbLimited(L) || isPower(L, g.away) || isPower(L, g.home);
  const teamKey = (lg, a) => lg + ":" + a;
  const followed = (lg, a) => prefs.teams.includes(teamKey(lg, a));

  // ---- Game helpers ----
  // Final means the sync marked it final; live games also carry a running score.
  const isFinal = g => g.status ? g.status === "final" : g.awayScore != null && g.homeScore != null;
  // Display tweaks for specific teams, kept here so data syncs cannot overwrite them.
  const WHITE_FILTER = "brightness(0) invert(1)";
  const YELLOW_FILTER = "brightness(0) saturate(100%) invert(88%) sepia(60%) saturate(1500%) hue-rotate(5deg) brightness(104%)";
  const GOLD_FILTER = "brightness(0) saturate(100%) invert(70%) sepia(70%) saturate(1200%) hue-rotate(2deg) brightness(100%)";
  const TEAM_TWEAKS = {
    "CFB:IOWA": { color: "#ffcd00" },
    "CFB:WAKE": { color: "#d2b589" },
    "CFB:TEX": { logoFilter: WHITE_FILTER },
    "CFB:UTAH": { logoFilter: WHITE_FILTER },
    "CFB:ALA": { logoFilter: WHITE_FILTER },
    "CFB:ORE": { logoFilter: YELLOW_FILTER },
    "NBA:HOU": { logoFilter: WHITE_FILTER },
    "NBA:TOR": { color: "#000000" },
    "NBA:UTAH": { color: "#f9a01b" },
    "CFB:SMU": { color: "#0033a1" },
    "NBA:ORL": { color: "#000000" },
    "CFB:OU": { logoFilter: WHITE_FILTER },
    "CFB:CIN": { color: "#ffffff" },
    "CFB:CLEM": { color: "#522d80" },
    "CFB:OSU": { color: "#a7a8aa" },
    "CFB:BAY": { color: "#ffb81c" },
    "CFB:KSU": { color: "#6d6e71" },
    "CFB:CAL": { color: "#fdb515" },
    "CFB:DUKE": { logoFilter: WHITE_FILTER },
    "CFB:TCU": { logoFilter: WHITE_FILTER },
    "CBB:DUKE": { logoFilter: WHITE_FILTER },
    "CFB:TENN": { logoFilter: WHITE_FILTER },
    "CFB:TA&M": { color: "#ffffff" },
    "CFB:WSU": { color: "#ffffff" },
    "NFL:LAR": { logoFilter: GOLD_FILTER },
    "NFL:NYJ": { logoFilter: WHITE_FILTER },
    // Logos that were hard to see on their own team color: keep the color, make the logo white.
    "CFB:AFA": { logoFilter: WHITE_FILTER }, "CFB:BUFF": { logoFilter: WHITE_FILTER }, "CFB:NEV": { logoFilter: WHITE_FILTER },
    "CFB:IU": { logoFilter: WHITE_FILTER }, "CFB:MSU": { logoFilter: WHITE_FILTER }, "CFB:PSU": { logoFilter: WHITE_FILTER },
    "CFB:UCLA": { logoFilter: WHITE_FILTER }, "CFB:USU": { logoFilter: WHITE_FILTER },
    "NFL:NYG": { logoFilter: WHITE_FILTER }, "NBA:PHI": { logoFilter: WHITE_FILTER }, "NHL:TB": { logoFilter: WHITE_FILTER },
    "MLB:ATH": { logoFilter: WHITE_FILTER }, "MLB:STL": { logoFilter: WHITE_FILTER }, "MLB:LAD": { logoFilter: WHITE_FILTER },
    "MLB:SD": { logoFilter: WHITE_FILTER }, "MLB:PHI": { logoFilter: WHITE_FILTER }, "MLB:TB": { logoFilter: WHITE_FILTER },
    "MLB:COL": { logoFilter: WHITE_FILTER }, "MLB:CIN": { logoFilter: WHITE_FILTER }, "MLB:KC": { logoFilter: WHITE_FILTER },
    "MLB:NYY": { logoFilter: WHITE_FILTER }
  };
  const team = (L, a) => {
    const t = L.data.teams[a];
    if (!t) return { name: a, color: "#555", alt: "#333", logo: null, division: "" };
    // College basketball uses the same school tweaks as college football, matched by abbreviation.
    const tw = TEAM_TWEAKS[teamKey(L.key, a)] || (L.college ? TEAM_TWEAKS["CFB:" + a] : undefined);
    return tw ? { ...t, ...tw } : t;
  };

  // ---- View state (in memory) ----
  const view = { league: "ALL", mode: "scores", week: {}, filter: "all", day: "today", freqInfo: false, trays: {} };
  function setDefaultWeeks() {
    leagues().forEach(L => { view.week[L.key] = null; });
  }
  // Leagues without week numbers (NBA, NHL, MLB, college basketball) use calendar weeks, Monday to Sunday.
  const hasWeekNumbers = L => L.data.games.some(g => g.week != null);
  function mondayOf(ds) {
    const [y, m, d] = ds.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
    return dateStr(dt);
  }
  // Postseason games reuse the regular season's week numbers, so they get their own chip.
  function weekKeyOf(L, g) {
    if (!hasWeekNumbers(L)) return mondayOf(parseWhen(L, g.when).date || "1970-01-01");
    return g.type === "POST" ? "post" : String(g.week);
  }
  function weekLabel(L, key) {
    if (key === "post") return L.key === "CFB" ? "Bowls" : "Playoffs";
    if (hasWeekNumbers(L)) return "W" + key;
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  // ---- Dates ----
  const pad = n => String(n).padStart(2, "0");
  const dateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayStr = () => dateStr(new Date());
  function parseWhen(L, when) {
    const m = String(when).match(/(\d{1,2})\/(\d{1,2}) (\d{1,2}:\d{2} [AP]M)/);
    if (!m) return { date: "", time: when, weekday: "" };
    const month = +m[1], day = +m[2];
    const season = L.data.season || new Date().getFullYear();
    const year = L.calendarYear || month >= 7 ? season : season + 1;
    return { date: `${year}-${pad(month)}-${pad(day)}`, time: m[3] + " ET", weekday: String(when).split(" ")[0] };
  }
  function fmtLong(ds) {
    const [y, m, d] = ds.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  }
  function fmtShort(ds) {
    const [y, m, d] = ds.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  }

  // ---- Markup helpers ----
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function teamLogo(L, a, cls = "lg") {
    const t = team(L, a);
    // No logo for this school: show a three-letter code on the tile instead.
    if (!t.logo) return `<span class="${cls} abbr-logo">${esc(String(a).slice(0, 3))}</span>`;
    // A recoloured logo is the same image with a CSS filter.
    if (t.logoFilter) return `<img class="${cls}" src="${t.logo}" alt="${esc(t.name)}" style="filter:${t.logoFilter}">`;
    return `<img class="${cls}" src="${t.logo}" alt="${esc(t.name)}">`;
  }
  function leagueBadge(L) {
    return L.logo ? `<img class="lg" src="${L.logo}" alt="${L.name}">` : `<span class="txt-badge" style="background:${L.color}">${L.name}</span>`;
  }
  const BROOM = `<svg class="mark" viewBox="0 0 48 48" aria-hidden="true"><line x1="37" y1="5" x2="25" y2="27" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M20 27 L30 27 L41 44 L9 44 Z" fill="currentColor"/><path d="M16 33 L14 43 M21 33 L20 43 M26 33 L27 43 M31 33 L34 43" stroke="#0b2a1a" stroke-width="1.3" stroke-linecap="round"/></svg>`;

  // ---- Routing (plain names only) ----
  const ROUTES = ["digest", "scores", "calendar", "customize", "bracket"];
  function route() {
    const h = (location.hash || "#" + prefs.start).slice(1).toLowerCase();
    return ROUTES.includes(h) ? h : prefs.start;
  }

  // ---- Header and nav ----
  const line = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    digest: `<svg viewBox="0 0 48 48" aria-hidden="true" fill="currentColor"><line x1="37" y1="5" x2="25" y2="27" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M20 27 L30 27 L41 44 L9 44 Z"/></svg>`,
    scores: line('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M8 10v4M16 10v4"/>'),
    calendar: line('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    customize: line('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>')
  };
  function renderChrome(r) {
    // The wordmark shrinks on every tab except Sweeps (the first tab).
    // Build the header once so the wordmark keeps its state and can animate between sizes.
    const hdr = $("hdr");
    hdr.classList.toggle("compact", r !== "digest");
    if (!hdr.dataset.built) { hdr.dataset.built = "1"; hdr.innerHTML = `
      <div>
        <div class="brand">SWEEP</div>
      </div>
      <span class="hdr-stamp" id="hdrStamp"></span>`; }
    // Live scores time sits in the header on the Scores tab.
    hdr.querySelector("#hdrStamp").textContent = liveStamp && anyLive() && r === "scores"
      ? `Updated ${liveStamp.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : "";
    const items = [["digest", "Sweeps"], ["scores", "Scores"], ["calendar", "Calendar"], ["customize", "Settings"]];
    $("nav").innerHTML = items.map(([k, label]) => {
      const on = r === k;
      return `<a href="#${k}" class="tab ${on ? "on" : ""}" ${on ? 'aria-current="page"' : ""}><span class="ni">${ICON[k]}</span><span class="tl">${label}</span></a>`;
    }).join("");
  }

  // ---- Sweeps (digest) ----
  // League logo for a sweep; the broom stands in when there is no league logo.
  function digestIcon(key) {
    const L = LG[key];
    return L && L.logo
      ? `<img class="sweep-logo" src="${L.logo}" alt="${esc(L.name)}">`
      : `<span class="sweep-logo broom" aria-hidden="true">${BROOM}</span>`;
  }
  // Water cooler: the latest day with finished games, ranked by how good both teams' records are.
  function waterCooler() {
    const finals = [];
    // Pro leagues only: the water cooler is about the big games people talk about.
    const PRO = ["NFL", "NBA", "NHL", "MLB"];
    leagues().forEach(L => {
      if (!L.hasData || !leagueShown(L.key) || !PRO.includes(L.key)) return;
      L.data.games.forEach(g => {
        if (!isFinal(g) || g.awayScore == null || g.homeScore == null) return;
        const p = parseWhen(L, g.when);
        if (p.date) finals.push({ L, g, p });
      });
    });
    if (!finals.length) return "";
    const latest = finals.reduce((m, x) => (x.p.date > m ? x.p.date : m), "");
    // Look back up to three days so the list fills to six even when the latest day has fewer games.
    const floor = addDays(latest, -2);
    const recent = finals.filter(x => x.p.date >= floor);
    // Win percentage per team in its league; both teams' percentages make the game's strength.
    const recs = new Map();
    const pctOf = (L, abbr) => {
      if (!recs.has(L.key)) recs.set(L.key, standingsFor(L).rec);
      const r = recs.get(L.key)[abbr];
      return r ? (r.w + r.t / 2) / Math.max(1, r.w + r.l + r.t) : 0.5;
    };
    const strength = x => pctOf(x.L, x.g.away) + pctOf(x.L, x.g.home);
    // Up to six games: every followed team's game first, then the rest; newest day first, strongest first within a day.
    const ranked = recent.slice().sort((a, b) => (a.p.date === b.p.date ? strength(b) - strength(a) : (a.p.date < b.p.date ? 1 : -1)));
    const mine = ranked.filter(x => followed(x.L.key, x.g.away) || followed(x.L.key, x.g.home));
    const day = mine.concat(ranked.filter(x => !mine.includes(x))).slice(0, Math.max(6, mine.length));
    return `<div class="section">Water cooler <button type="button" class="link-btn" data-go-yesterday="1" aria-label="See yesterday's scores">Yesterday &rarr;</button></div>
      <div class="tiles-flat wc">${day.map((x, i) => calTile(x.L, x.g, x.p, i)).join("")}</div>`;
  }
  // Next big event: the first one that hasn't ended, with its tile photo (or league panel).
  function upNext() {
    const e = EV.filter(ev => (ev.end || ev.when) >= todayStr()).sort((x, y) => x.when.localeCompare(y.when))[0];
    if (!e) return "";
    const range = e.end && e.end !== e.when ? `${fmtShort(e.when)} – ${fmtShort(e.end)}` : fmtShort(e.when);
    const lg = leagues().find(L => L.name === e.sport) || leagues().find(L => L.key === String(e.sport).toUpperCase());
    const bg = esc(e.panel || SPORT_BG[String(e.sport).toUpperCase()] || e.color || "#17261d");
    const media = e.image && e.fit === "contain"
      ? `<div class="ev-img ev-logo" style="background:${bg}"><img class="${e.blend ? "blend-" + esc(e.blend) : ""}" style="${e.scale ? `transform:scale(${Number(e.scale)})` : ""}" src="${esc(e.image)}" alt=""></div>`
      : e.image
      ? `<img class="ev-img" style="${e.zoom ? `transform:scale(${Number(e.zoom)})` : ""}" src="${esc(e.image)}" alt="">`
      : lg && lg.logo
        ? `<div class="ev-img ev-logo" style="background:${bg}"><img src="${esc(lg.logo)}" alt=""></div>`
        : `<div class="ev-img ev-ph" style="background:${bg}"></div>`;
    // Scorebugs for games in this event's league on the event's dates, when the schedule has any.
    const last = e.end || e.when;
    const isCFP = /CFP|playoff/i.test(e.name);
    const games = lg && lg.hasData && lg.data ? lg.data.games.filter(g => { const d = parseWhen(lg, g.when).date; return d && d >= e.when && d <= last && (!isCFP || g.playoff); }) : [];
    const n = games.length, cols = n <= 2 ? 1 : n === 4 ? 2 : 3;
    const tiles = games.length ? `<div class="tiles-flat wc" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${games.map((g, i) => calTile(lg, g, parseWhen(lg, g.when), i, true)).join("")}</div>` : "";
    return `<div class="section">Next Big Event</div>
      <article class="ev-card next-event">${media}<div class="ev-over"><b>${esc(e.name)}</b><span>${range}</span></div>${isCFP ? '<a class="bracket-btn" href="#bracket">Bracket</a>' : ""}</article>${tiles}`;
  }
  // College Football Playoff bracket: one column per round, with the same scorebugs as Sweeps.
  function screenBracket() {
    const lg = leagues().find(L => L.key === "CFB");
    if (!lg || !lg.hasData || !lg.data) return `<div class="stub">The bracket is not loaded yet.</div>`;
    const events = EV.filter(ev => /CFP/i.test(ev.name)).sort((x, y) => x.when.localeCompare(y.when));
    const playoff = lg.data.games.filter(g => g.playoff);
    const cols = events.map(ev => ({ name: ev.name, when: ev.when, end: ev.end || ev.when, games: [] }));
    const first = { name: "First Round", when: "", end: "", games: [] };
    playoff.forEach(g => {
      const d = parseWhen(lg, g.when).date;
      if (!d) return;
      const col = cols.find(c => d >= c.when && d <= c.end);
      if (col) col.games.push(g);
      else if (cols.length && d < cols[0].when) first.games.push(g);
    });
    const today = todayStr();
    // Rounds that have not started yet, with no games listed, show TBD slots on their dates.
    const future = c => c.games.length === 0 && (c.end || c.when) >= today;
    const all = (first.games.length ? [first] : []).concat(cols).filter(c => c.games.length || future(c));
    if (!all.length) return `<div class="bk-head">College Football Playoff Bracket</div><div class="stub">No playoff games are listed yet.</div>`;
    const byTime = (a, b) => { const x = parseWhen(lg, a.when), y = parseWhen(lg, b.when); return x.date === y.date ? (x.time > y.time ? 1 : -1) : (x.date > y.date ? 1 : -1); };
    const dayLabel = d => d ? new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
    const tbdSlots = c => {
      const n = /Championship/i.test(c.name) ? 1 : /Semifinal/i.test(c.name) ? 2 : 4;
      const slot = `<div class="bk-tbd"><div class="bk-tbd-t">TBD</div><div class="bk-tbd-d">${esc(dayLabel(c.when))}${c.end && c.end !== c.when ? " – " + esc(dayLabel(c.end)) : ""}</div></div>`;
      return Array.from({ length: n }, () => slot).join("");
    };
    // Each round is lined up with the round it feeds: a finished game sits beside the game its winner plays in.
    all.forEach(c => c.games.sort(byTime));
    const winnerOf = g => (isFinal(g) && g.awayScore != null && g.homeScore != null && g.awayScore !== g.homeScore)
      ? (g.awayScore > g.homeScore ? g.away : g.home) : null;
    for (let i = all.length - 2; i >= 0; i--) {
      const prev = all[i], next = all[i + 1];
      if (!prev.games.length || !next.games.length) continue;
      const feeds = prev.games.slice();
      const ordered = [];
      next.games.forEach(ng => {
        const idx = feeds.findIndex(p => { const w = winnerOf(p); return w && (w === ng.away || w === ng.home); });
        if (idx >= 0) ordered.push(feeds.splice(idx, 1)[0]);
      });
      prev.games = ordered.concat(feeds);
    }
    // The round being played now (or the next one) gets a gold band.
    const curIdx = (() => {
      const live = all.findIndex(c => c.when && c.when <= today && c.end >= today);
      if (live >= 0) return live;
      const next = all.findIndex(c => c.when && c.when >= today);
      return next >= 0 ? next : all.length - 1;
    })();
    // A round whose games are all final shrinks to small scorebugs.
    const isDone = c => c.games.length > 0 && c.games.every(isFinal);
    const columns = all.map((c, ci) => `<div class="bk-col ${ci === curIdx ? "current" : ""} ${isDone(c) ? "done" : ""}">
        <div class="bk-title">${esc(c.name)}</div>
        ${c.games.length ? c.games.map((g, i) => calTile(lg, g, parseWhen(lg, g.when), i, true)).join("") : tbdSlots(c)}
      </div>`).join("");
    return `<div class="bk-head">College Football Playoff Bracket</div><div class="bk-cols">${columns}</div>`;
  }
  // Top-of-page banner while a big event is on: its name and the games played today.
  function bigEventBanner() {
    const today = todayStr();
    const e = EV.find(ev => ev.when <= today && (ev.end || ev.when) >= today);
    if (!e) return "";
    const lg = leagues().find(L => L.name === e.sport) || leagues().find(L => L.key === String(e.sport).toUpperCase());
    const isCFP = /CFP|playoff/i.test(e.name);
    const todays = lg && lg.hasData && lg.data ? lg.data.games.filter(g => { const p = parseWhen(lg, g.when); return p.date === today && (!isCFP || g.playoff); }) : [];
    const lines = todays.map(g => {
      const p = parseWhen(lg, g.when);
      return `<div class="bb-g">${esc(team(lg, g.away).name)} at ${esc(team(lg, g.home).name)} · ${esc(p.time)}</div>`;
    }).join("");
    return `<div class="big-banner"><div class="bb-k">Big Event Today</div><div class="bb-t">${esc(e.name)}</div>${lines}</div>`;
  }
  // From The Ringer: one headline and link, shown on alternate days (headline and link only, no article text).
  function ringerCard() {
    const R = window.SWEEP_RINGER || {};
    const items = R.items || [];
    if (!items.length || Math.floor(Date.now() / 864e5) % 2 !== 0) return "";
    const it = items[0];
    return `<div class="section">From The Ringer</div>
      <a class="ringer-card" href="${esc(it.url)}" target="_blank" rel="noopener">
        <div class="hl">${esc(it.title)}</div>
        <div class="sm">${fmtShort(it.date)} · Read on The Ringer</div>
      </a>`;
  }
  function screenDigest() {
    // Each league's frequency decides which digest items it shows: daily = all, big = items marked big, outlook = items marked outlook.
    const visible = D.bullets.filter(b => { const f = freqFor(b.league); return f === "daily" || (f === "big" ? b.big : b.outlook); });
    const bullets = visible.map((b, i) => `
      <details class="bullet" style="--i:${i}">
        <summary>
          ${digestIcon(b.league)}
          <div><div class="hl">${esc(b.headline)}</div></div>
          <span class="chev">▼</span>
        </summary>
        <div class="more">
          <div>${esc(b.details)}</div>
          <div class="when">Source: <a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.source)}</a>${b.dated ? "" : " · date not confirmed"}</div>
        </div>
      </details>`).join("");
    return `<div class="dgst">
      ${bigEventBanner()}
      <div class="digest-date">${fmtLong(D.date)}</div>
      <div class="dgst-cols">
        <div class="dgst-main"><div class="grid">${bullets}</div>${ringerCard()}</div>
        <div class="dgst-side">${waterCooler()}</div>
      </div>
      <div class="dgst-event">${upNext()}</div></div>`;
  }

  // ---- Scores ----
  // League picker, styled like the CFB Hub: a row of logo tiles with a gold ring on the chosen league.
  // Phones fold it behind a button that shows the current league.
  let leaguesOpen = false;
  const PRO = ["NFL", "NBA", "NHL", "MLB"];
  // A league is in season if it has a game within two weeks either side of today.
  function inSeason(L) {
    if (L.key === "ALL") return true;
    if (!L.hasData) return false;
    const lo = dateStr(new Date(Date.now() - 14 * 864e5)), hi = dateStr(new Date(Date.now() + 14 * 864e5));
    return L.data.games.some(g => { const d = parseWhen(L, g.when).date; return d && d >= lo && d <= hi; });
  }
  function leagueTile(L, current) {
    const art = L.logo
      ? `<img src="${L.logo}" alt="">`
      : `<span class="lgt-txt" style="background:${L.color}">${L.name}</span>`;
    const off = !inSeason(L);
    const note = !L.hasData ? " (coming soon)" : off ? " (off season)" : "";
    return `<button type="button" class="lgt ${current === L.key ? "on" : ""} ${off ? "off" : ""}" data-league="${L.key}" aria-pressed="${current === L.key}" aria-label="${L.name}${note}" title="${L.name}${note}"><span class="lgt-art">${art}</span></button>`;
  }
  // The "All" tile: every followed league on one screen.
  const ALL = { key: "ALL", name: "All", color: "#17261d", logo: null, hasData: true };
  function leagueTiles(current, onlyShown) {
    const allTile = `<div class="cg">${leagueTile(ALL, current)}</div>`;
    const shown = leagues().filter(L => !onlyShown || leagueShown(L.key));
    const pro = shown.filter(L => PRO.includes(L.key)), more = shown.filter(L => !PRO.includes(L.key));
    const group = (label, list) => list.length ? `<div class="cg"><span class="cgl">${label}</span>${list.map(L => leagueTile(L, current)).join("")}</div>` : "";
    return allTile + group("Pro", pro) + (pro.length && more.length ? '<span class="csep"></span>' : "") + group("College & more", more);
  }
  // League tiles in one row that scrolls sideways: All first, then each followed league.
  function leaguePicker() {
    const shown = leagues().filter(L => leagueShown(L.key));
    return `<div class="lgstrip" role="group" aria-label="Leagues">${[ALL, ...shown].map(L => leagueTile(L, view.league)).join("")}</div>`;
  }

  // Offseason card: the champion from the last postseason game, and a countdown to the next regular-season game.
  const CHAMP_TITLE = { MLB: "World Series", NFL: "Super Bowl", NBA: "NBA Finals", NHL: "Stanley Cup Final", CFB: "National Championship", CBB: "National Championship" };
  function offseasonCard(L) {
    if (inSeason(L)) return "";
    const post = L.data.games.filter(g => g.type === "POST" && isFinal(g));
    let champ = "";
    if (post.length) {
      const last = post.slice().sort((a, b) => (parseWhen(L, a.when).date < parseWhen(L, b.when).date ? -1 : 1)).pop();
      const pair = [last.away, last.home];
      const series = post.filter(g => pair.includes(g.away) && pair.includes(g.home));
      const wins = {};
      pair.forEach(t => (wins[t] = 0));
      series.forEach(g => { wins[g.awayScore > g.homeScore ? g.away : g.home]++; });
      const [w, l] = pair.slice().sort((a, b) => wins[b] - wins[a]);
      const score = series.length > 1 ? `${wins[w]}–${wins[l]}` : `${w === last.away ? last.awayScore : last.homeScore}–${w === last.away ? last.homeScore : last.awayScore}`;
      champ = `<div class="os-champ"><span class="os-title">${CHAMP_TITLE[L.key] || "Champion"}</span>${teamLogo(L, w, "")}<b>${esc(team(L, w).name)}</b><span>won ${score}</span></div>`;
    }
    const nx = L.data.next;
    let next = "";
    if (nx) {
      const when = new Date(nx.date);
      const days = Math.max(0, Math.ceil((when - Date.now()) / 864e5));
      const at = when.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      next = `<div class="os-next"><div class="os-days"><b>${days}</b><span>${days === 1 ? "day" : "days"} until the next game</span></div>
        <div class="os-when">${esc(team(L, nx.away).name)} at ${esc(team(L, nx.home).name)} · ${at}</div></div>`;
    }
    return `<div class="offseason"><div class="os-tag">Offseason</div>${champ}${next}</div>`;
  }
  // All: live games first (any league, any day), then today's games grouped by league.
  function screenAll() {
    const today = todayStr();
    const yesterday = dateStr(new Date(Date.now() - 864e5));
    const isYesterday = view.day === "yesterday";
    const target = isYesterday ? yesterday : today;
    const dayBar = `<div class="seg day-seg" role="group" aria-label="Day"><button class="${isYesterday ? "" : "on"}" data-day="today">Today</button><button class="${isYesterday ? "on" : ""}" data-day="yesterday">Yesterday</button></div>`;
    const rank = g => (g.status === "live" ? 0 : isFinal(g) ? 2 : 1);
    const live = [], byLeague = [];
    leagues().forEach(L => {
      if (!L.hasData || !leagueShown(L.key)) return;
      const games = [];
      L.data.games.forEach(g => {
        if (!gameVisible(L, g)) return;
        const p = parseWhen(L, g.when);
        if (g.status === "live") live.push({ L, g, p });
        else if (p.date === target) games.push({ L, g, p });
      });
      if (games.length) byLeague.push({ L, games: games.sort((x, y) => rank(x.g) - rank(y.g)) });
    });
    if (!live.length && !byLeague.length) {
      return `${dayBar}<div class="stub">No games ${isYesterday ? "yesterday" : "today"} in the leagues you follow.</div>`;
    }
    let idx = 0;
    const group = (L, list) => `<section class="all-sec" style="--lc:${L.color}">
        <div class="all-h">${leagueBadge(L)}<span>${esc(L.name)}</span></div>
        <div class="grid">${list.map(({ L: l, g, p }) => strip(l, g, p, idx++, false)).join("")}</div></section>`;
    const liveBlock = live.length && !isYesterday
      ? `<div class="section live-h">Live now</div>${leagues().map(L => ({ L, games: live.filter(x => x.L === L) })).filter(x => x.games.length).map(x => group(x.L, x.games)).join("")}`
      : "";
    const todayBlock = byLeague.map(({ L, games }) => group(L, games)).join("");
    return `${dayBar}${liveBlock}<div class="section">${isYesterday ? "Yesterday" : "Today"}</div>${todayBlock}`;
  }
  function screenScores() {
    const picker = leaguePicker();
    if (view.league === "ALL") return `${picker}${screenAll()}`;
    const L = leagueOf(view.league);
    if (!leagueShown(L.key)) return `${picker}<div class="stub">${L.name} is hidden. Turn it back on in Customize.</div>`;
    if (!L.hasData) return `${picker}<div class="stub">${L.name} scores and standings are coming soon.</div>`;

    const offseason = offseasonCard(L);
    const modes = `<div class="seg" role="group" aria-label="View">
      <button class="${view.mode === "scores" ? "on" : ""}" data-mode="scores">Scores</button>
      <button class="${view.mode === "standings" ? "on" : ""}" data-mode="standings">Standings</button>${oddsFor(L) ? `<button class="${view.mode === "odds" ? "on" : ""}" data-mode="odds">Odds</button>` : ""}</div>`;
    if (view.mode === "standings") return `${picker}${modes}<div class="stand">${standingsBlocks(L, true)}</div>`;
    if (view.mode === "odds" && oddsFor(L)) return `${picker}${modes}${oddsBlock(L)}`;

    const today = todayStr();
    const recent = dateStr(new Date(Date.now() - 3 * 864e5));
    const stale = L.data.games.some(g => { const d = parseWhen(L, g.when).date; return !isFinal(g) && d && d < today && d >= recent; });
    const banner = stale ? `<div class="banner">${L.name} scores after ${esc(L.data.asOf)} aren't loaded yet, so those games show as scheduled.</div>` : "";
    const keys = [...new Set(L.data.games.map(g => weekKeyOf(L, g)))].sort((a, b) => {
      if (a === "post" || b === "post") return a === b ? 0 : a === "post" ? 1 : -1;
      return hasWeekNumbers(L) ? a - b : a < b ? -1 : a > b ? 1 : 0;
    });
    let cur = view.week[L.key];
    if (!keys.includes(cur)) {
      if (hasWeekNumbers(L)) {
        // Open on the latest week that has results.
        const finals = new Set(L.data.games.filter(isFinal).map(g => weekKeyOf(L, g)));
        const withResults = keys.filter(k => finals.has(k));
        cur = withResults.length ? withResults[withResults.length - 1] : keys[keys.length - 1];
      } else {
        const thisWeek = mondayOf(todayStr());
        // This week if it has games, otherwise the next week with games, otherwise the latest week with results.
        const finalKeys = new Set(L.data.games.filter(isFinal).map(g => weekKeyOf(L, g)));
        cur = keys.includes(thisWeek) ? thisWeek : (keys.find(k => k > thisWeek) || keys.filter(k => finalKeys.has(k)).pop() || keys[keys.length - 1]);
      }
      view.week[L.key] = cur;
    }
    const weeks = keys.map(k => `<button class="${cur === k ? "on" : ""}" data-week="${k}">${weekLabel(L, k)}</button>`).join("");
    const games = L.data.games.filter(g => weekKeyOf(L, g) === cur && gameVisible(L, g));
    const byDay = {};
    games.forEach(g => {
      const p = parseWhen(L, g.when);
      (byDay[p.date] = byDay[p.date] || []).push({ g, p });
    });
    let i = 0;
    const body = Object.keys(byDay).sort().map(ds => `
      <div class="day-h">${fmtShort(ds)}</div>
      <div class="grid c3">${byDay[ds].map(({ g, p }) => strip(L, g, p, i++)).join("")}</div>`).join("");
    return `${picker}${offseason}
      <div class="toolbar">${modes}<div class="week-row">${weeks}</div></div>
      ${banner}
      ${body || '<div class="stub">No games in this week.</div>'}`;
  }
  function strip(L, g, p, i, withWhen = false) {
    const a = team(L, g.away), h = team(L, g.home);
    const done = isFinal(g);
    const aWin = done && g.awayScore > g.homeScore;
    const hWin = done && g.homeScore > g.awayScore;
    // Scheduled games have no scores yet, so the start time sits in the middle instead of two dashes.
    const live = g.status === "live";
    const showScore = done || live;
    const aScore = showScore ? g.awayScore ?? 0 : "";
    const hScore = showScore ? g.homeScore ?? 0 : "";
    const fin = done
      ? `<span class="fin">Final</span>`
      : live
        ? `<span class="fin live">${esc(g.liveDetail || "Live")}</span>`
        : `<span class="mid">${esc(p.weekday)} ${esc(p.time)}</span>`;
    // Tapping a game opens a details drawer below it (kept open across re-renders).
    const gid = esc(`${L.key}|${g.id || g.when + g.away + g.home}`);
    const open = openGames.has(gid);
    const line = g.line ? esc(g.line) : "No line yet";
    return `<div class="gi ${open ? "open" : ""}">
      <div class="strip in ${live ? "live" : ""}" style="--i:${i}" role="img" data-gx="${gid}" aria-expanded="${open}" aria-label="${esc(a.name)} ${aScore}, ${esc(h.name)} ${hScore}, ${done ? "final" : esc(p.time)}">
        <div class="half a ${done && !aWin ? "lose" : ""}" style="background:${a.color}">${teamLogo(L, g.away, "")}${showScore ? `<span class="n">${aScore}</span>` : ""}</div>
        <div class="half h ${done && !hWin ? "lose" : ""}" style="background:${h.color}">${showScore ? `<span class="n">${hScore}</span>` : ""}${teamLogo(L, g.home, "")}</div>
        ${fin}
      </div>
      <div class="gdet"><div class="gdet-in">
        <div class="gd-teams">${esc(a.name)} at ${esc(h.name)}</div>
        <div class="gd-row"><span>Line</span><b>${line}</b></div>
      </div></div>
      ${withWhen ? `<div class="when">${esc(a.name)} at ${esc(h.name)}</div>` : ""}</div>`;
  }

  // ---- Calendar (all leagues with data) ----
  // Calendar: a continuous list of days that have games, starting at a chosen date.
  const openGames = new Set();  // score games the viewer opened for details
  // League sections start open on today and earlier days, closed on future days. calFlip holds the sections the viewer changed from that default, keyed by day and league.
  const calFlip = new Set();
  const calDefaultOpen = ds => ds <= todayStr();
  const calIsOpen = key => calDefaultOpen(key.split("|")[0]) !== calFlip.has(key);
  const addDays = (ds, n) => { const d = new Date(ds + "T12:00:00"); d.setDate(d.getDate() + n); return dateStr(d); };
  // Calendar tile: team-colored bars with logos, score on the right, status underneath. Three across.
  function calTile(L, g, p, i, withDate) {
    const a = team(L, g.away), h = team(L, g.home);
    const done = isFinal(g), live = g.status === "live";
    const showScore = done || live;
    const aLose = done && !(g.awayScore > g.homeScore);
    const hLose = done && !(g.homeScore > g.awayScore);
    const bar = (t, abbr, score, lose) => `<div class="tb ${lose ? "lose" : ""}" style="background:${t.color}">${teamLogo(L, abbr, "tlogo")}${showScore ? `<span class="ts">${score ?? 0}</span>` : ""}</div>`;
    const when = withDate && p.date ? `${fmtShort(p.date)} · ${p.time}` : p.time;
    const foot = done ? "Final" : live ? esc(g.liveDetail || "Live") : esc(when);
    return `<div class="tile ${live ? "live" : ""}" style="--i:${i}" role="img" aria-label="${esc(a.name)} ${g.awayScore ?? ""}, ${esc(h.name)} ${g.homeScore ?? ""}, ${esc(foot)}">${bar(a, g.away, g.awayScore, aLose)}${bar(h, g.home, g.homeScore, hLose)}<span class="tf ${live ? "live" : ""}">${foot}</span></div>`;
  }
  function calDaySection(ds, entries) {
    let shownL = 0, idx = 0;
    const sections = leagues().filter(L => entries.some(e => e.L === L)).map(L => {
      const list = entries.filter(e => e.L === L);
      const key = `${ds}|${L.key}`;
      const open = calIsOpen(key);
      return `<section class="cal-sec ${open ? "" : "closed"}" style="--lc:${L.color};--i:${Math.min(shownL++, 8)}">
        <button type="button" class="cal-h" data-cal="${esc(key)}" aria-expanded="${open}">
          <span class="cal-name">${leagueBadge(L)}${esc(L.name)}</span><span class="cal-count">${list.length} ${list.length === 1 ? "game" : "games"}</span><i aria-hidden="true">▾</i>
        </button>
        <div class="cal-body"><div class="cal-inner"><div class="tiles">${list.map(({ g, p }) => calTile(L, g, p, Math.min(idx++, 8))).join("")}</div></div></div>
      </section>`;
    }).join("");
    const allOpen = leagues().filter(L => entries.some(e => e.L === L)).every(L => calIsOpen(`${ds}|${L.key}`));
    // My teams: no league drawers, just that day's games for the followed teams.
    if (view.filter === "mine") {
      const flat = leagues().filter(L => entries.some(e => e.L === L)).flatMap(L => entries.filter(e => e.L === L).map(({ g, p }) => calTile(L, g, p, Math.min(idx++, 8))));
      const tlabel = `${fmtShort(ds)}${ds === todayStr() ? ` <span class="cal-today-tag">Today</span>` : ""}`;
      return `<div class="cal-day"><div class="cal-dayh"><span class="cal-daylabel">${tlabel}</span></div><div class="tiles tiles-flat">${flat.join("")}</div></div>`;
    }
    const label = `${fmtShort(ds)}${ds === todayStr() ? ` <span class="cal-today-tag">Today</span>` : ""}`;
    return `<div class="cal-day"><div class="cal-dayh"><span class="cal-daylabel">${label}</span><button type="button" class="cal-dayall ${allOpen ? "" : "closed"}" data-calday="${esc(ds)}" aria-label="Open or close all leagues for this day"><i aria-hidden="true">▾</i></button></div>${sections}</div>`;
  }
  // Big events panel colors by league (used where an event has no photo).
  const SPORT_BG = { NFL: "#013369", CFB: "#1f5fa8", CBB: "#1f5fa8", MLB: "#002d72", NHL: "#000000", NBA: "#c8102e", GOLF: "#b5162b" };
  function screenCalendar() {
    const filters = [["all", "All"], ["mine", "My teams"], ["events", "Big events"]];
    const start = view.calStart || todayStr();
    const calDays = view.calDays || 60;
    const top = `<div class="cal-top">
        <div class="cal-filters">${filters.map(([k, l]) => `<button class="chip ${view.filter === k ? "on" : ""}" data-filter="${k}">${l}</button>`).join("")}</div>
        ${start === todayStr() ? "" : '<button class="chip cal-today" data-today="1">Today</button>'}
        <label class="cal-pick" aria-label="Pick a date"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg><input type="date" id="calpick" value="${start}"></label>
      </div>`;
    if (view.filter === "events") {
      const upcoming = EV.filter(e => (e.end || e.when) >= todayStr()).sort((x, y) => x.when.localeCompare(y.when));
      const range = e => e.end && e.end !== e.when ? `${fmtShort(e.when)} – ${fmtShort(e.end)}` : fmtShort(e.when);
      const rows = upcoming.map(e => {
        // Own picture if we have one, otherwise the sport's league logo on white, otherwise a colored panel.
        const lg = leagues().find(L => L.name === e.sport) || leagues().find(L => L.key === String(e.sport).toUpperCase());
        const bg = esc(e.panel || SPORT_BG[String(e.sport).toUpperCase()] || e.color || "#17261d");
        const media = e.image && e.fit === "contain"
          ? `<div class="ev-img ev-logo" style="background:${bg}"><img class="${e.blend ? "blend-" + esc(e.blend) : ""}" style="${e.scale ? `transform:scale(${Number(e.scale)})` : ""}" src="${esc(e.image)}" alt=""></div>`
          : e.image
          ? `<img class="ev-img" style="${e.zoom ? `transform:scale(${Number(e.zoom)})` : ""}" src="${esc(e.image)}" alt="">`
          : lg && lg.logo
            ? `<div class="ev-img ev-logo" style="background:${bg}"><img src="${esc(lg.logo)}" alt=""></div>`
            : `<div class="ev-img ev-ph" style="background:${bg}"></div>`;
        return `<article class="ev-card">
          ${media}
          <div class="ev-over"><b>${esc(e.name)}</b><span>${range(e)}</span></div>
        </article>`;
      }).join("");
      return `${top}<div class="section">Big events</div>${rows ? `<div class="ev-grid">${rows}</div>` : '<div class="stub">No upcoming big events in the list.</div>'}`;

    }

    // Collect games from every visible league, from the start date for a stretch of days.
    const end = addDays(start, calDays - 1);
    const days = {};
    leagues().forEach(L => {
      if (!L.hasData || !leagueShown(L.key)) return;
      L.data.games.forEach(g => {
        if (!gameVisible(L, g)) return;
        const p = parseWhen(L, g.when);
        if (!p.date || p.date < start || p.date > end) return;
        (days[p.date] = days[p.date] || []).push({ L, g, p });
      });
    });
    let note = "";
    let keep = () => true;
    if (view.filter === "mine") {
      if (!prefs.teams.length) note = '<div class="note">Pick your teams in Customize to see only their games.</div>';
      keep = e => followed(e.L.key, e.g.away) || followed(e.L.key, e.g.home);
    }
    const dayKeys = Object.keys(days).sort().filter(ds => days[ds].some(keep));
    const body = dayKeys.map(ds => calDaySection(ds, days[ds].filter(keep))).join("");
    const empty = dayKeys.length ? "" : '<div class="stub">No games in this stretch of days.</div>';
    const more = `<button type="button" class="cal-more" data-more="1">Show more days</button>`;
    return `${top}${note}${body}${empty}${more}`;
  }

  // ---- Info: standings ----
  function standingsFor(L) {
    const rec = {};
    Object.keys(L.data.teams).forEach(a => { rec[a] = { w: 0, l: 0, t: 0 }; });
    let last = "";
    L.data.games.filter(g => (!g.type || g.type === "REG") && isFinal(g)).forEach(g => {
      if (!rec[g.away] || !rec[g.home]) return;
      const p = parseWhen(L, g.when).date;
      if (p > last) last = p;
      const a = rec[g.away], h = rec[g.home];
      if (g.awayScore > g.homeScore) { a.w++; h.l++; }
      else if (g.homeScore > g.awayScore) { h.w++; a.l++; }
      else { a.t++; h.t++; }
    });
    const pct = r => (r.w + r.t / 2) / Math.max(1, r.w + r.l + r.t);
    const groups = {};
    Object.keys(rec).forEach(a => {
      const div = team(L, a).division || "All teams";
      (groups[div] = groups[div] || []).push(a);
    });
    const sorted = Object.keys(groups).sort().map(div => ({
      div,
      rows: groups[div].sort((x, y) => pct(rec[y]) - pct(rec[x]) || team(L, x).name.localeCompare(team(L, y).name))
    }));
    return { rec, last, sorted };
  }
  // Championship odds from FanDuel (data/odds.js), top 10 per league.
  // Odds are parked: the tab stays hidden until this is turned back on.
  const ODDS_PARKED = true;
  function oddsFor(L) {
    if (ODDS_PARKED) return null;
    const o = window.SWEEP_ODDS && window.SWEEP_ODDS.leagues && window.SWEEP_ODDS.leagues[L.key];
    return o && o.outcomes && o.outcomes.length ? o : null;
  }
  function oddsBlock(L) {
    const o = oddsFor(L);
    const prob = p => p < 0 ? -p / (-p + 100) : 100 / (p + 100);
    const top = Math.max(...o.outcomes.map(x => prob(x.price)));
    const price = p => (p > 0 ? "+" : "") + p;
    return `<div class="odds">
      <p class="odds-note">${esc(o.title || "Championship")} odds at ${esc(o.bookmaker || "FanDuel")}. Updated ${esc(o.updated ? fmtLong(o.updated.slice(0, 10)) : (window.SWEEP_ODDS.updated || ""))}. Odds change, so check FanDuel before you bet.</p>
      ${o.outcomes.map((x, i) => `<div class="odds-row">
        <span class="odds-rank">${i + 1}</span>
        <span class="odds-name">${esc(x.name)}</span>
        <span class="odds-bar"><i style="width:${Math.round(prob(x.price) / top * 100)}%"></i></span>
        <span class="odds-price">${price(x.price)}</span></div>`).join("")}
    </div>`;
  }
  function standingsBlocks(L, compact) {
    const { rec, last, sorted } = standingsFor(L);
    const codes = (window.SWEEP_CLINCH && window.SWEEP_CLINCH.leagues && window.SWEEP_CLINCH.leagues[L.key]) || {};
    const tag = c => c === "z" ? '<span class="clinch z">Division</span>' : c === "x" ? '<span class="clinch x">Playoffs</span>' : c === "e" ? '<span class="clinch e">Out</span>' : "";
    const blocks = sorted.map(({ div, rows }) => `
      <div class="div"><h3>${esc(div)}</h3>
        <table class="${compact ? "compact" : ""}">
        ${rows.map(a => `<tr class="${codes[a] === "e" ? "out" : ""}"><td class="name">${teamLogo(L, a)}${esc(team(L, a).name)}${tag(codes[a])}</td><td>${rec[a].w}</td><td>${rec[a].l}</td><td>${rec[a].t}</td></tr>`).join("")}
        </table></div>`).join("");
    return `<div class="note">Based on final games through ${last ? fmtShort(last) : "the latest data"}.</div>${blocks}`;
  }

  // ---- Customize ----
  // Teams, one dropdown per league. Inside each league, teams are grouped by division (pro) or
  // conference (college). College shows only FBS (football) and Division I (basketball) teams.
  // Dark or light text, whichever reads better on the team's color (same color as its scorebug).
  function inkOn(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
    if (!m) return "#fff";
    const n = parseInt(m[1], 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? "#111" : "#fff";
  }
  function teamButton(L, a) {
    const t = team(L, a);
    return `<button class="tbtn ${followed(L.key, a) ? "on" : ""}" style="background:${t.color};color:${inkOn(t.color)}" data-team="${L.key}:${a}" aria-pressed="${followed(L.key, a)}">
        ${teamLogo(L, a, "")}${esc(t.name)}
      </button>`;
  }
  const tdOpen = new Set();  // team drawers the viewer opened, kept across redraws
  document.addEventListener("toggle", e => {
    if (!e.target.matches || !e.target.matches("details.tdrop")) return;
    e.target.open ? tdOpen.add(e.target.dataset.lk) : tdOpen.delete(e.target.dataset.lk);
  }, true);
  function teamDropdowns() {
    let leagueIdx = 0;
    const parts = leagues().filter(L => L.hasData).map(L => {
      // One level per league: every team in the league, alphabetical.
      const teams = Object.keys(L.data.teams).filter(a => (!L.college || L.data.teams[a].d1 === true) && (!cbbLimited(L) || isPower(L, a)));
      teams.sort((x, y) => team(L, x).name.localeCompare(team(L, y).name));
      const saved = teams.filter(a => followed(L.key, a)).length;
      return `<details class="tdrop" data-lk="${L.key}" ${tdOpen.has(L.key) ? "open" : ""} style="--lc:${L.color};--i:${leagueIdx++}">
        <summary>${L.name}<small>${saved ? saved + " followed · " : ""}${teams.length} teams</small></summary>
        <div class="tlist">${teams.map(a => teamButton(L, a)).join("")}</div>
      </details>`;
    });
    return parts.length ? parts.join("") : '<div class="stub">Teams appear here once a league has data.</div>';
  }
  function screenCustomize() {
    // Leagues are tiles: "My leagues" (shown, red − to remove) and "Additional leagues" (hidden, green + to add).
    const tile = (L, move) => {
      const shown = leagueShown(L.key);
      const art = L.logo ? `<img src="${L.logo}" alt="">` : `<span class="lgt-txt" style="background:${L.color}">${L.name}</span>`;
      const arrows = move ? `<div class="ltile-move">
          <button type="button" data-move="${L.key}" data-dir="-1" aria-label="Move ${L.name} earlier" ${move.first ? "disabled" : ""}>&#9664;</button>
          <button type="button" data-move="${L.key}" data-dir="1" aria-label="Move ${L.name} later" ${move.last ? "disabled" : ""}>&#9654;</button>
        </div>` : "";
      return `<div class="ltile ${move ? "mv" : ""}">
        <div class="ltile-art ${L.hasData ? "" : "soon"}">${art}${L.hasData ? "" : '<span class="soon-tag">Soon</span>'}</div>
        <div class="ltile-name">${L.name}</div>
        ${arrows}
        <button type="button" class="ltile-btn ${shown ? "minus" : "plus"}" data-hide="${L.key}"
          aria-label="${shown ? "Remove" : "Add"} ${L.name} ${shown ? "from" : "to"} my leagues">${shown ? "&minus;" : "+"}</button>
      </div>`;
    };
    const mine = leagues().filter(L => leagueShown(L.key));
    const extra = leagues().filter(L => !leagueShown(L.key));
    // Settings groups fold into trays: tap a title to open or close it.
    const tray = (k, title, body, extra = "") => {
      const open = !!view.trays[k];
      return `<div class="tray tray-${k} ${open ? "open" : ""}">
        <div class="tray-h" data-tray="${k}" role="button" tabindex="0" aria-expanded="${open}"><span class="tray-t">${title}</span>${extra}<i class="tray-arrow" aria-hidden="true">${open ? "&#9652;" : "&#9662;"}</i></div>
        ${open ? `<div class="tray-b">${body}</div>` : ""}
      </div>`;
    };
    const leaguesBody = `
      <div class="sub">My leagues</div>
      ${mine.length ? `<div class="ltile-grid">${mine.map((L, i) => tile(L, { first: i === 0, last: i === mine.length - 1 })).join("")}</div>` : '<div class="note">Add a league below to see it here.</div>'}
      ${extra.length ? `<div class="sub">Additional leagues</div><div class="ltile-grid">${extra.map(tile).join("")}</div>` : ""}`;
    const startBody = `<div class="seg" role="group" aria-label="Tab to open first">
        ${[["digest", "Sweeps"], ["scores", "Scores"], ["calendar", "Calendar"]].map(([k, n]) => `<button type="button" class="${prefs.start === k ? "on" : ""}" data-start="${k}"><span class="start-ico">${ICON[k]}</span>${n}</button>`).join("")}
      </div>`;
    const freqBody = `${view.freqInfo ? `<div class="freq-explain">${FREQ_INFO.map(([k, n, d]) => `<p><b>${n}</b> ${d}</p>`).join("")}</div>` : ""}
      ${leagues().some(L => leagueShown(L.key)) ? `<div class="freq">
        <div class="freq-head"><span></span>${FREQS.map(f => `<span>${FREQ_NAMES[f]}</span>`).join("")}</div>
        ${leagues().filter(L => leagueShown(L.key)).map(L => `<div class="freq-row">
          <span class="freq-name">${L.logo ? `<img src="${L.logo}" alt="${L.name}">` : L.name}</span>
          ${FREQS.map(f => `<button type="button" class="freq-opt ${freqFor(L.key) === f ? "on" : ""}" data-freq-league="${L.key}" data-freq="${f}" aria-pressed="${freqFor(L.key) === f}" aria-label="${L.name}: ${FREQ_NAMES[f]}" title="${FREQ_NAMES[f]}">${Array(FREQ_BROOMS[f]).fill(BROOM).join("")}</button>`).join("")}
        </div>`).join("")}
      </div>` : '<div class="note">Add a league to My leagues to set how often it shows.</div>'}`;
    const teamsBody = `<div class="note">Used by the My teams filter on Calendar. Open a league to pick teams.</div>${teamDropdowns()}`;
    const infoBtn = `<button type="button" class="info-btn" data-freq-info="1" aria-expanded="${view.freqInfo}" aria-label="What the sweep frequency levels mean">i</button>`;
    return `${tray("leagues", "My Leagues", leaguesBody)}
      ${tray("teams", "My Teams", teamsBody)}
      ${tray("freq", "Sweep Frequency", freqBody, view.trays.freq ? infoBtn : "")}
      ${tray("start", "Opens First", startBody)}`;
  }

  // ---- Render ----
  let lastRoute = null;
  function render() {
    const r = route();
    renderChrome(r);
    const body = { digest: screenDigest, scores: screenScores, calendar: screenCalendar, customize: screenCustomize, bracket: screenBracket }[r];
    const el = $("view");
    // Same page (a filter, day, league or week tap): keep the scroll position and skip replaying entrance animations, so taps respond at once.
    const same = r === lastRoute;
    lastRoute = r;
    if (!same) el.scrollTop = 0;
    el.innerHTML = `<div class="screen ${same ? "still" : ""}">${body()}</div>`;
    // Keep the chosen week visible in a long, sideways-scrolling week row.
    const on = el.querySelector(".week-row .on");
    if (on && on.parentNode) on.parentNode.scrollLeft = on.offsetLeft - on.parentNode.clientWidth / 2 + on.offsetWidth / 2;
    updateScrollHint();
    // Open the bracket on the round being played now.
    if (!same && r === "bracket") {
      const cur = el.querySelector(".bk-col.current");
      if (cur && cur.parentNode) cur.parentNode.scrollLeft = cur.offsetLeft - cur.parentNode.clientWidth / 2 + cur.offsetWidth / 2;
    }
  }
  // A soft fade above the tab bar while there is more to scroll down to.
  function updateScrollHint() {
    const v = $("view");
    if (!v) return;
    // Wait for the launch animation to finish before showing the fade.
    if (document.getElementById("intro")) { setTimeout(updateScrollHint, 300); return; }
    document.body.classList.toggle("more", v.scrollHeight - v.scrollTop - v.clientHeight > 12);
  }
  window.addEventListener("load", () => {
    $("view").addEventListener("scroll", updateScrollHint, { passive: true });
    window.addEventListener("resize", updateScrollHint);
    setTimeout(updateScrollHint, 1800);
  });

  // ---- Events (delegated) ----
  document.addEventListener("click", e => {
    if (e.target.closest("#lgbtn")) { leaguesOpen = !leaguesOpen; render(); return; }
    const gy = e.target.closest("[data-go-yesterday]");
    if (gy) { view.league = "ALL"; view.day = "yesterday"; location.hash = "#scores"; render(); return; }
    const dy = e.target.closest("[data-day]");
    if (dy) { view.day = dy.dataset.day; render(); return; }
    const st = e.target.closest("[data-start]");
    if (st) { prefs.start = st.dataset.start; savePrefs(); render(); return; }
    const fi = e.target.closest("[data-freq-info]");
    if (fi) { view.freqInfo = !view.freqInfo; render(); return; }
    const tr = e.target.closest("[data-tray]");
    if (tr) { view.trays[tr.dataset.tray] = !view.trays[tr.dataset.tray]; render(); return; }
    const fq = e.target.closest("[data-freq]");
    if (fq) { prefs.freq[fq.dataset.freqLeague] = fq.dataset.freq; savePrefs(); render(); return; }
    const t = e.target.closest("[data-team],[data-hide],[data-move],[data-league],[data-week],[data-filter],[data-cal],[data-calday],[data-gx],[data-today],[data-more],[data-mode]");
    if (!t) return;
    if (t.dataset.gx) {
      const k = t.dataset.gx, nowOpen = !openGames.has(k);
      nowOpen ? openGames.add(k) : openGames.delete(k);
      t.closest(".gi").classList.toggle("open", nowOpen);
      t.setAttribute("aria-expanded", String(nowOpen));
      return;
    }
    if (t.dataset.cal) {
      // Toggle in place (no re-render) so the CSS transition can run.
      const k = t.dataset.cal, nowOpen = !calIsOpen(k);
      nowOpen !== calDefaultOpen(k.split("|")[0]) ? calFlip.add(k) : calFlip.delete(k);
      t.closest(".cal-sec").classList.toggle("closed", !nowOpen);
      t.setAttribute("aria-expanded", String(nowOpen));
      return;
    }
    if (t.dataset.calday) {
      // Open or close every league section for that day in place: open all unless they are all open already.
      const day = t.closest(".cal-day"), btns = [...day.querySelectorAll(".cal-h")];
      const target = !btns.every(b => calIsOpen(b.dataset.cal));
      btns.forEach(b => {
        const k = b.dataset.cal;
        target !== calDefaultOpen(k.split("|")[0]) ? calFlip.add(k) : calFlip.delete(k);
        b.closest(".cal-sec").classList.toggle("closed", !target);
        b.setAttribute("aria-expanded", String(target));
      });
      t.closest(".cal-dayall").classList.toggle("closed", !target);
      return;
    }
    if (t.dataset.league) { view.league = t.dataset.league; leaguesOpen = false; render(); return; }
    if (t.dataset.team) {
      const k = t.dataset.team;
      prefs.teams = prefs.teams.includes(k) ? prefs.teams.filter(x => x !== k) : prefs.teams.concat(k);
      savePrefs();
    } else if (t.dataset.today) {
      view.calStart = null;
      view.calDays = null;
    } else if (t.dataset.more) {
      view.calDays = (view.calDays || 60) + 60;
    } else if (t.dataset.hide) {
      const k = t.dataset.hide;
      prefs.hidden = leagueShown(k) ? prefs.hidden.concat(k) : prefs.hidden.filter(x => x !== k);
      savePrefs();
    } else if (t.dataset.move) {
      moveLeague(t.dataset.move, +t.dataset.dir);
    } else if (t.dataset.league) {
      view.league = t.dataset.league;
    } else if (t.dataset.mode) {
      view.mode = t.dataset.mode;
    } else if (t.dataset.week) {
      view.week[view.league] = t.dataset.week;
    } else if (t.dataset.filter) {
      view.filter = t.dataset.filter;
    }
    render();
  });

  // ---- Pull to refresh (touch, when the page is at the top) ----
  function refreshData() {
    // Re-run each data script with a fresh query string so the browser skips its cached copy.
    const loads = [...document.querySelectorAll('script[src^="data/"]')].map(s => new Promise(done => {
      const n = document.createElement("script");
      n.src = s.getAttribute("src").split("?")[0] + "?t=" + Date.now();
      n.onload = done; n.onerror = done;
      document.body.appendChild(n);
    }));
    return Promise.all(loads).then(() => { loadLeagueData(); render(); });
  }
  const ptr = document.createElement("div");
  ptr.id = "ptr"; ptr.setAttribute("aria-hidden", "true");
  ptr.innerHTML = `${BROOM.replace('class="mark"', 'class="ptr-broom"')}<b class="dust d1"></b><b class="dust d2"></b><b class="dust d3"></b>`;
  document.body.appendChild(ptr);
  // Soft screen over the page while a refresh sweeps; taps are held until it finishes.
  const veil = document.createElement("div");
  veil.id = "ptr-veil";
  document.body.appendChild(veil);
  // Centered broom. Drag feedback grows it in; a refresh always finishes its full back-and-forth sweep before it hides.
  const SWEEP_MS = 1200;
  let ptrStart = 0;
  function setPtr(d, spin) {
    const k = Math.min(d / 60, 1);
    ptr.style.opacity = k;
    ptr.style.transform = `translate(-50%, -50%) scale(${0.6 + 0.4 * k})`;
    ptr.classList.toggle("spinning", !!spin);
    veil.classList.toggle("on", !!spin);
  }
  function endSweep() {
    const t = Date.now() - ptrStart;
    const wait = Math.max(1, Math.ceil(t / SWEEP_MS)) * SWEEP_MS - t;
    setTimeout(() => setPtr(0), wait);
  }
  let ptrY = null, ptrDist = 0, ptrBusy = false;
  document.addEventListener("touchstart", e => {
    const v = document.getElementById("view");
    if (ptrBusy || (v && v.scrollTop > 0) || window.scrollY > 0) { ptrY = null; return; }
    ptrY = e.touches[0].clientY; ptrDist = 0;
  }, { passive: true });
  document.addEventListener("touchmove", e => {
    if (ptrY == null) return;
    const dy = e.touches[0].clientY - ptrY;
    ptrDist = dy > 0 ? Math.min(dy * 0.5, 110) : 0;
    setPtr(ptrDist);
  }, { passive: true });
  document.addEventListener("touchend", () => {
    if (ptrY == null) return;
    const go = ptrDist >= 60;
    ptrY = null;
    if (!go) { setPtr(0); return; }
    ptrBusy = true; ptrStart = Date.now(); setPtr(60, true);
    refreshData().finally(() => { ptrBusy = false; endSweep(); });
  });

  // ---- Live scores: ask ESPN directly while games are on, so scores don't wait for the sync job ----
  const ESPN_API = "https://site.api.espn.com/apis/site/v2/sports";
  const ESPN_PATH = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb", CFB: "football/college-football", CBB: "basketball/mens-college-basketball" };
  const ESPN_GROUP = { CFB: "80", CBB: "50" };
  let liveStamp = null;
  let liveTimer = null;
  const etDate = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(x => [x.type, x.value]));
    return `${p.year}${p.month}${p.day}`;
  };
  const anyLive = () => leagues().some(L => L.hasData && L.data.games.some(g => g.status === "live"));
  async function refreshLive() {
    const today = todayStr();
    const targets = leagues().filter(L => ESPN_PATH[L.key] && L.hasData && leagueShown(L.key)
      && L.data.games.some(g => g.status === "live" || (parseWhen(L, g.when).date === today && !isFinal(g))));
    if (!targets.length) return;
    let changed = false;
    await Promise.all(targets.map(async L => {
      const group = ESPN_GROUP[L.key] ? `&groups=${ESPN_GROUP[L.key]}` : "";
      try {
        const res = await fetch(`${ESPN_API}/${ESPN_PATH[L.key]}/scoreboard?dates=${etDate()}${group}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        const byId = new Map(L.data.games.map(g => [String(g.id), g]));
        (json.events || []).forEach(ev => {
          const g = byId.get(String(ev.id));
          const comp = ev.competitions && ev.competitions[0];
          if (!g || !comp || !comp.competitors) return;
          const side = {};
          comp.competitors.forEach(c => { side[c.homeAway] = c; });
          if (!side.home || !side.away) return;
          const st = (ev.status && ev.status.type) || {};
          const status = st.completed ? "final" : st.state === "in" ? "live" : "scheduled";
          const num = c => (c.score == null || c.score === "" ? null : Number(c.score));
          const next = {
            status,
            awayScore: status === "scheduled" ? null : num(side.away),
            homeScore: status === "scheduled" ? null : num(side.home),
            liveDetail: status === "live" ? (st.shortDetail || "") : undefined
          };
          const before = JSON.stringify([g.status, g.awayScore, g.homeScore, g.liveDetail]);
          Object.assign(g, next);
          if (JSON.stringify([g.status, g.awayScore, g.homeScore, g.liveDetail]) !== before) changed = true;
        });
      } catch (e) { /* keep the last synced data */ }
    }));
    liveStamp = new Date();
    // Redraw only the score screens, so open Settings dropdowns stay put.
    if (changed && ["scores", "calendar"].includes(route())) render();
  }
  function scheduleLive() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(async () => {
      if (!document.hidden) await refreshLive();
      scheduleLive();
    }, anyLive() ? 30000 : 180000);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshLive().then(scheduleLive); });

  // Date picked on the Calendar: start the list there.
  document.addEventListener("change", e => {
    if (e.target.id === "calpick" && e.target.value) { view.calStart = e.target.value; view.calDays = null; render(); }
  });
  window.addEventListener("hashchange", render);
  // Launch: a broom uncovers the SWEEP word full screen, then the word moves into the header. Once per browser session.
  // Launch: the header's green bar wipes in from the left like a squeegee, the broom leads the wipe,
  // and SWEEP appears on the bar where the header title sits. Then the overlay fades to the real header.
  function playIntro() {
    if (sessionStorage.getItem("sweepIntro") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const header = document.querySelector("header"), target = document.querySelector("header .brand");
    if (!header || !target) return;
    sessionStorage.setItem("sweepIntro", "1");
    const hr = header.getBoundingClientRect(), br = target.getBoundingClientRect(), cs = getComputedStyle(target), hs = getComputedStyle(header);
    const intro = document.createElement("div");
    intro.id = "intro";
    intro.setAttribute("aria-hidden", "true");
    intro.innerHTML = `<div class="intro-bar"></div><div class="intro-word">SWEEP</div><div class="intro-broom">${BROOM.replace('class="mark"', 'class="ptr-broom"')}</div>`;
    document.body.appendChild(intro);
    const bar = intro.querySelector(".intro-bar"), word = intro.querySelector(".intro-word"), broom = intro.querySelector(".intro-broom");
    Object.assign(bar.style, { top: hr.top + "px", height: hr.height + "px", background: hs.backgroundImage, backgroundColor: hs.backgroundColor });
    Object.assign(word.style, { left: br.left + "px", top: br.top + "px", fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, letterSpacing: cs.letterSpacing, lineHeight: cs.lineHeight });
    broom.style.top = (hr.top + hr.height / 2 - 60) + "px";
    const dur = 800, ease = "ease-in-out";
    bar.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: dur, easing: ease, fill: "forwards" });
    broom.animate([{ transform: "translateX(-60px)" }, { transform: "translateX(calc(100vw - 60px))" }], { duration: dur, easing: ease, fill: "forwards" });
    word.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: dur - 200, fill: "both" });
    setTimeout(() => {
      intro.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: "forwards" }).finished.then(() => intro.remove());
    }, 1300);
  }
  window.addEventListener("load", () => {
    loadLeagueData();
    setDefaultWeeks();
    render();
    playIntro();
    refreshLive().finally(scheduleLive);
  });
})();
