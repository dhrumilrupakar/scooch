// Turns the site's raw totals into a period to look at, the period before it, and a few plain sentences about both.
// Everything here is arithmetic and fixed rules: no AI service, no cost, and the same numbers always say the same thing.

export const DEFAULT_ALERTS = { connect: 90, change: 25, errors: 3, storage: 70 };
export const FREE_BYTES = 1e9; // Neon's free plan in January 2027
const dayKey = (d) => d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
const sum = (o) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);
const byApp = new Set(["room", "join", "shared", "minutes", "report", "length", "size"]); // the rest is about the whole site

const empty = (slots) => ({
  room: 0, join: 0, shared: 0, hours: 0, signup: 0, visits: 0, peak: 0,
  daily: { movie: { room: Array(slots).fill(0), join: Array(slots).fill(0) }, music: { room: Array(slots).fill(0), join: Array(slots).fill(0) }, fresh: Array(slots).fill(0), back: Array(slots).fill(0), signup: Array(slots).fill(0), hours: Array(slots).fill(0), met: Array(slots).fill(0), never: Array(slots).fill(0) },
  clock: Array.from({ length: 7 }, () => Array(24).fill(0)), // Monday first
  report: {}, length: {}, size: {}, refused: {}, device: {}, error: {}, kept: {},
});

export function summarise({ rows, since }, days, app) {
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const wide = days > 90 ? 7 : 1, slots = Math.ceil(days / wide), index = new Map(), starts = [];
  for (let i = 0; i < days * 2; i++) { const d = new Date(today); d.setDate(d.getDate() - i); index.set(dayKey(d), i); if (i < days && i % wide === wide - 1 || i === days - 1) starts.unshift(d); }
  const now = empty(slots), before = empty(slots);
  for (const { hour, event, kind, n } of rows) { // hours are stored in UTC and shown in your own time
    const at = new Date(`${hour}:00:00Z`), ago = index.get(dayKey(at));
    if (ago == null) continue;
    const [name, rest] = byApp.has(event) ? kind.split(":") : [null, kind];
    if (name && app !== "both" && name !== app) continue;
    const into = ago < days ? now : before, slot = slots - 1 - Math.floor((ago % days) / wide), { daily } = into;
    if (event === "room" || event === "join") { into[event] += n; daily[name][event][slot] += n; into.clock[(at.getDay() + 6) % 7][at.getHours()] += n; }
    else if (event === "shared") into.shared += n;
    else if (event === "minutes") { into.hours += n / 60; daily.hours[slot] += n / 60; }
    else if (event === "signup") { into.signup += n; daily.signup[slot] += n; }
    else if (event === "active") { into.visits += n; daily[kind === "new" ? "fresh" : "back"][slot] += n; }
    else if (event === "peak") into.peak = Math.max(into.peak, n);
    else if (into[event]) {
      into[event][rest] = (into[event][rest] ?? 0) + n;
      if (event === "report" && rest.startsWith("connected-")) daily[rest === "connected-never" ? "never" : "met"][slot] += n;
    }
  }
  for (const part of [now, before]) {
    const r = part.report;
    part.met = (r["connected-fast"] ?? 0) + (r["connected-okay"] ?? 0) + (r["connected-slow"] ?? 0);
    part.never = r["connected-never"] ?? 0;
    part.tried = part.met + part.never;
    part.reach = part.tried ? (part.met / part.tried) * 100 : null;
  }
  const edge = new Date(today); edge.setDate(edge.getDate() - days * 2 + 1);
  const comparable = (event) => since[event] && new Date(`${since[event]}:00:00Z`) <= edge; // counted for the whole of both periods
  const names = starts.map((d) => wide === 1 ? d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) : `Week of ${d.toLocaleDateString([], { month: "short", day: "numeric" })}`);
  return { now, before, names, days, app, since, comparable, weekly: wide > 1 };
}

const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString([], { weekday: "long" }));
export const weekday = (i) => WEEKDAYS[i];
export const clockHour = (h) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });
export function busiest(clock) {
  let best = { n: 0 };
  clock.forEach((row, d) => row.forEach((n, h) => { if (n > best.n) best = { n, d, h }; }));
  return best;
}

// Of the people who signed up in a given week, how many came back in each week after.
export function cohorts(kept) {
  const weeks = {};
  for (const [key, n] of Object.entries(kept)) { const [start, after] = key.split("+"); (weeks[start] ??= [])[Number(after)] = n; }
  const thisWeek = Date.now() / 864e5 + 3;
  return Object.entries(weeks).filter(([, row]) => row[0]).sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([start, row]) => ({ start: new Date(`${start}T12:00:00Z`), size: row[0], row, weeks: Math.floor(thisWeek / 7) - Math.floor((Date.parse(`${start}T00:00:00Z`) / 864e5 + 3) / 7) }));
}

const count = (n, one, many = `${one}s`) => `${Math.round(n).toLocaleString()} ${Math.round(n) === 1 ? one : many}`;
const ORDER = { bad: 0, warn: 1, info: 2, good: 3 };

// What deserves attention, worst first. Each needs enough numbers behind it before it may speak.
export function insights({ data, overview, health, alerts }) {
  const { now, before, days } = data, out = [], say = (level, title, why, go) => out.push({ level, title, why, go });
  const r = now.report, rules = overview?.rules, limits = { ...DEFAULT_ALERTS, ...alerts };

  if (now.tried >= 5) {
    if (now.reach < limits.connect) say(now.reach < limits.connect - 15 ? "bad" : "warn", `${count(now.never, "person", "people")} out of ${Math.round(now.tried)} couldn’t connect`, health?.relay ? "You have a relay, so this is unusual. Ask one of them which network they were on." : "Their network blocks direct connections, and the site has no relay to go around that. A phone hotspot or other Wi-Fi usually works.");
    else say("good", `${Math.round(now.reach)}% of guests get connected`, `That is ${Math.round(now.met)} of the ${Math.round(now.tried)} who tried.`);
    if (now.met >= 5 && (r["connected-slow"] ?? 0) / now.met > 0.3) say("info", "Connecting is slow for many", `${count(r["connected-slow"], "guest")} waited more than 10 seconds before the picture or music arrived.`);
  }
  if ((r.dropped ?? 0) >= 5 && r.dropped > now.met / 2) say("warn", `Connections broke off ${count(r.dropped, "time")}`, "People came back by themselves, but it interrupts the evening. Weak Wi-Fi at the host’s end is the usual reason.");
  if (now.room >= 5 && now.shared / now.room < 0.5 && data.since.shared) say("info", `${count(now.room - now.shared, "room")} of ${Math.round(now.room)} never had a guest`, "People may be trying it alone, or the invite didn’t reach anyone. Showing your own friends how to invite is the quickest fix.");
  const change = (event, title) => {
    const a = now[event], b = before[event];
    if (!data.comparable(event) || Math.max(a, b) < 8 || !b) return;
    const by = ((a - b) / b) * 100;
    if (Math.abs(by) >= limits.change) say(by > 0 ? "good" : "warn", `${title} ${by > 0 ? "up" : "down"} ${Math.round(Math.abs(by))}%`, `${Math.round(a).toLocaleString()} in the last ${days} days, ${Math.round(b).toLocaleString()} in the ${days} before.`);
  };
  change("join", "People joining rooms is"); change("signup", "New accounts are"); change("hours", "Time spent together is");

  const no = now.refused;
  if (no.full >= 3) say("warn", `Rooms were full ${count(no.full, "time")}`, rules && rules.seats < 8 ? `You limit rooms to ${count(rules.seats, "guest")}. Eight is the most the site allows.` : "Hosts can offer up to eight seats when they open a room. Some pick fewer.", rules?.seats < 8 && "controls");
  if (no.password >= 5) say("info", `A room password was wrong ${count(no.password, "time")}`, "A few is normal. Many at once can mean somebody is guessing; rooms can be locked from the Rooms tab.", "rooms");
  if (no["signin-closed"] >= 3) say("info", `${count(no["signin-closed"], "person", "people")} couldn’t make an account`, "Your sign-up setting turned them away. Add them to the list, or open sign-up.", "controls");
  if (no["signin-email"] >= 3) say("info", `${count(no["signin-email"], "sign-in")} used an address we refuse`, "Only Gmail, Google Workspace and Yahoo addresses are let in, which keeps throwaway accounts out.");
  const trouble = (no["signin-failed"] ?? 0) + (no["signin-expired"] ?? 0);
  if (trouble >= 3) say("warn", `Sign-in broke ${count(trouble, "time")}`, "If this keeps up, check that the Google client secret in Vercel is still the right one.", "system");
  if (r["film-format"] >= 3 && r["film-format"] > (r.film ?? 0) * 0.2) say("info", `${count(r["film-format"], "film")} couldn’t be played properly`, "The file had sound or a picture that browsers don’t support. The room shows the host how to convert it.");
  if (r["song-failed"] >= 3) say("info", `${count(r["song-failed"], "song")} didn’t play`, "Either the file never arrived, or YouTube doesn’t allow that video on other websites.");

  const errors = sum(now.error), worst = Object.entries(now.error).sort((a, b) => b[1] - a[1])[0];
  if (errors >= limits.errors) say("bad", `The server failed ${count(errors, "time")}`, `Most often at ${worst[0]}. The details are in Vercel, under Logs.`);
  if (health?.database_bytes > FREE_BYTES * limits.storage / 100) say("warn", `The database is ${Math.round(health.database_bytes / FREE_BYTES * 100)}% full`, "Neon’s free plan stops at about 1 GB.", "system");

  const old = cohorts(now.kept).filter((c) => c.weeks >= 1), base = old.reduce((n, c) => n + c.size, 0);
  if (base >= 5) { const back = old.reduce((n, c) => n + (c.row[1] ?? 0), 0) / base * 100; say(back >= 30 ? "good" : "info", `${Math.round(back)}% come back the week after signing up`, `Out of ${count(base, "new person", "new people")} in this period.`); }
  const top = busiest(now.clock);
  if (now.room + now.join >= 20) say("info", `${weekday(top.d)}s around ${clockHour(top.h)} are busiest`, "Publish updates at another time, so nobody’s evening is interrupted.");

  const idle = overview?.rooms.filter((x) => !x.live).length ?? 0;
  if (idle >= 3) say("info", `${count(idle, "room")} ${idle === 1 ? "is" : "are"} open with nobody inside`, `They close by themselves ${rules.hours} hours after the host left. You can clear them now.`, "rooms");
  if (rules) {
    const off = [!rules.movie && "Scooch is switched off", !rules.music && "OpenGarage is switched off", rules.signups === "closed" && "new accounts are closed", rules.hosts === "admins" && "only admins can open rooms", !rules.cameras && "cameras are off", !rules.youtube && "YouTube is off"].filter(Boolean);
    if (off.length) say("info", "You have limits switched on", `${off.join(", ").replace(/^./, (c) => c.toUpperCase())}. Worth checking that you still want this.`, "controls");
  }
  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}

export function csv(rows) {
  const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
  return ["hour (UTC),what,kind,count", ...rows.map((r) => [cell(r.hour), cell(r.event), cell(r.kind), Math.round(r.n * 100) / 100].join(","))].join("\n");
}
