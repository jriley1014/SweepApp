// Mock data from the walkthrough video. Replace with live feeds later.
// Logos are the copies in logos/ (NFL Hub team logos; Death Franchises league logos).
window.SWEEP_DATA = (function () {
  const LEAGUES = {
    NFL:  { name: "NFL",  color: "#013369", logo: "logos/nfl.webp" },
    NBA:  { name: "NBA",  color: "#c9082a", logo: "logos/nba.webp" },
    NHL:  { name: "NHL",  color: "#111111", logo: "logos/nhl.webp" },
    MLB:  { name: "MLB",  color: "#002d72", logo: "logos/mlb.webp" },
    NCAA: { name: "NCAA", color: "#1d428a", logo: null },
    ATP:  { name: "ATP",  color: "#2b6cb0", logo: null }
  };

  const TEAMS = {
    DEN: { name: "Broncos",   color: "#fb4f14", logo: "logos/broncos.webp" },
    NE:  { name: "Patriots",  color: "#002244", logo: "logos/patriots.webp" },
    SEA: { name: "Seahawks",  color: "#002244", logo: "logos/seahawks.webp" },
    LAR: { name: "Rams",      color: "#003594", logo: "logos/rams.webp" },
    BUF: { name: "Bills",     color: "#00338d", logo: "logos/bills.webp" },
    SF:  { name: "49ers",     color: "#aa0000", logo: "logos/49ers.webp" }
  };

  const SWEEP_FEED = [
    { league: "NFL", head: "2/8: Super Bowl LX: Seahawks v. Patriots",
      items: ["1/25: Seahawks defeated Rams in shootout", "1/25: Patriots defeated Broncos in defensive snow-down"] },
    { league: "NBA", head: "2/5: NBA Trade Deadline Approaching",
      items: ["Pistons remain surprise of NBA standings", "2/15: Los Angeles All-Star Game; see who's in"] },
    { league: "NCAA", head: "One month in to conference play",
      items: ["Arizona and Michigan remain favorites to win", "Top-25: Another weekly scramble"] }
  ];

  const OTHER_FEED = [
    { league: "ATP", head: "1/30: Djokovic defeats Sinner for Australian Open",
      items: ["Djokovic adds to legacy by winning in 5 sets", "Tennis generations still sharing the baton"] }
  ];

  const NFL_SECTIONS = [
    { title: "Super Bowl", games: [
      { id: "sb", date: "2/9 6:30 EST", away: "SEA", home: "NE", label: "SEA -4.5", status: "upcoming" } ] },
    { title: "Championship Week (1/25)", games: [
      { id: "c1", date: "1/25/2026", away: "DEN", home: "NE", status: "final" },
      { id: "c2", date: "1/25/2026", away: "SEA", home: "LAR", status: "final" } ] },
    { title: "Divisional Round (1/17 - 1/18)", games: [
      { id: "d1", date: "1/18/2026", away: "DEN", home: "BUF", status: "final" },
      { id: "d2", date: "1/17/2026", away: "SEA", home: "SF", status: "final" } ] }
  ];

  // Quarter-by-quarter scoring and team stats for final games.
  const GAME_DETAIL = {
    c1: { aQ: [7, 0, 0, 0],  hQ: [3, 0, 7, 0],   stats: [["First downs", 17, 19], ["Total yards", 312, 338], ["Turnovers", 2, 1], ["Time of poss.", "29:10", "30:50"]] },
    c2: { aQ: [7, 7, 7, 10], hQ: [0, 14, 7, 6],  stats: [["First downs", 22, 18], ["Total yards", 401, 355], ["Turnovers", 0, 2], ["Time of poss.", "31:44", "28:16"]] },
    d1: { aQ: [7, 10, 7, 9], hQ: [7, 10, 3, 10], stats: [["First downs", 20, 21], ["Total yards", 380, 395], ["Turnovers", 1, 2], ["Time of poss.", "30:02", "29:58"]] },
    d2: { aQ: [7, 7, 10, 7], hQ: [0, 0, 6, 0],   stats: [["First downs", 24, 12], ["Total yards", 420, 231], ["Turnovers", 0, 3], ["Time of poss.", "33:10", "26:50"]] }
  };

  // Final scores, derived from the quarter data so they always agree with it.
  const total = q => q.reduce((a, b) => a + b, 0);
  Object.keys(GAME_DETAIL).forEach(id => {
    const d = GAME_DETAIL[id];
    d.aT = total(d.aQ);
    d.hT = total(d.hQ);
  });

  return { LEAGUES, TEAMS, SWEEP_FEED, OTHER_FEED, NFL_SECTIONS, GAME_DETAIL };
})();
