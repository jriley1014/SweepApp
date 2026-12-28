// Hand-kept list of big events for the Calendar's "Big events" filter.
// when = start date, end = last day (optional). image = preview picture path (optional; a colored card shows until one is added).
// Dates marked confirmed:false are estimates and still need checking before we rely on them.
window.SWEEP_EVENTS = [
  { name: "CFP quarterfinals", fit: "contain", bg: "#000", blend: "screen", panel: "#000000", image: "icons/events/cfp.jpg", sport: "CFB", when: "2026-12-30", end: "2027-01-01", color: "#1d428a", note: "College Football Playoff. Dates to confirm.", confirmed: false },
  { name: "CFP semifinals", fit: "contain", bg: "#000", blend: "screen", panel: "#000000", image: "icons/events/cfp.jpg", sport: "CFB", when: "2027-01-08", end: "2027-01-09", color: "#1d428a", note: "College Football Playoff. Dates to confirm.", confirmed: false },
  { name: "CFP Championship", fit: "contain", bg: "#000", blend: "screen", panel: "#000000", image: "icons/events/cfp.jpg", sport: "CFB", when: "2027-01-19", color: "#1d428a", note: "Championship game. Dates to confirm.", confirmed: false },
  { name: "NFL Playoffs", fit: "contain", bg: "#fff", image: "icons/events/nfl-playoffs.webp", sport: "NFL", when: "2027-01-16", end: "2027-01-17", color: "#013369", note: "Wild Card round. Dates to confirm.", confirmed: false },
  { name: "Super Bowl LXI", fit: "contain", scale: 1.2, panel: "#000000", image: "icons/events/super-bowl-lxi-logo.png", sport: "NFL", when: "2027-02-14", color: "#013369", note: "Championship game. Dates to confirm.", confirmed: false },
  { name: "March Madness", fit: "contain", bg: "#fff", scale: 1.2, panel: "#005eb8", image: "icons/events/march-madness-2027.png", sport: "CBB", when: "2027-03-16", end: "2027-04-05", color: "#7a1f3d", note: "NCAA tournament, first four to championship. Dates to confirm.", confirmed: false },
  { name: "MLB Opening Day", sport: "MLB", when: "2027-03-25", color: "#002d72", note: "Dates to confirm.", confirmed: false },
  { name: "The Masters", image: "icons/events/masters.jpg", sport: "Golf", when: "2027-04-08", end: "2027-04-11", color: "#2f6b3a", note: "Augusta National. Dates to confirm.", confirmed: false },
  { name: "PGA Championship", sport: "Golf", when: "2027-05-13", end: "2027-05-16", color: "#2f6b3a", note: "Dates to confirm.", confirmed: false },
  { name: "Stanley Cup Final", sport: "NHL", fit: "contain", panel: "#000000", image: "icons/events/stanley-cup-final.png", when: "2027-06-01", end: "2027-06-15", color: "#111111", note: "Championship series. Dates to confirm.", confirmed: false },
  { name: "NBA Finals", fit: "contain", bg: "#fff", blend: "multiply", panel: "#f5c542", image: "icons/events/nba-finals.webp", sport: "NBA", when: "2027-06-03", end: "2027-06-16", color: "#c9082a", note: "Championship series. Dates to confirm.", confirmed: false },
  { name: "U.S. Open", sport: "Golf", when: "2027-06-17", end: "2027-06-20", color: "#2f6b3a", note: "Dates to confirm.", confirmed: false },
  { name: "The Open", sport: "Golf", when: "2027-07-15", end: "2027-07-18", color: "#2f6b3a", note: "Dates to confirm.", confirmed: false },
  { name: "CFB season starts", sport: "CFB", when: "2027-08-28", color: "#1d428a", note: "Week 0. Dates to confirm.", confirmed: false },
  { name: "NFL season kickoff", sport: "NFL", when: "2027-09-09", color: "#013369", note: "Dates to confirm.", confirmed: false },
  { name: "World Series", sport: "MLB", when: "2027-10-26", end: "2027-11-01", color: "#002d72", note: "Championship series. Dates to confirm.", confirmed: false },
  { name: "NHL season starts", sport: "NHL", when: "2027-10-07", color: "#111111", note: "Dates to confirm.", confirmed: false },
  { name: "NBA season starts", sport: "NBA", when: "2027-10-19", color: "#c9082a", note: "Dates to confirm.", confirmed: false },
  { name: "CBB season starts", sport: "CBB", when: "2027-11-09", color: "#7a1f3d", note: "Dates to confirm.", confirmed: false }
];
