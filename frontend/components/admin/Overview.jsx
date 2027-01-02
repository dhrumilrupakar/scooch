"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { DEFAULT_ALERTS, cohorts, csv, insights, summarise } from "@/lib/insights";
import { ErrorText, Icon, Spinner } from "../base";
import { APP_SERIES, Bars, Clock, Cohorts, Rows, Spark, VISIT_SERIES } from "./charts";
import { Pane, Pick, SMALL, post, useLoad } from "./parts";

const WHOLE = "Counts the whole site, both apps together.";
const named = (names, from) => names.map(([id, name, tint]) => [name, from[id] ?? 0, tint]);
const ranked = (from, names = {}) => Object.entries(from).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => [names[id] ?? id, n]);
const merged = (from) => { const out = {}; for (const [k, n] of Object.entries(from)) out[k] = (out[k] ?? 0) + n; return out; };
const REFUSALS = { full: "Room was full", locked: "Room was locked", password: "Wrong room password", "signin-email": "Address we don’t accept", "signin-blocked": "Blocked account", "signin-closed": "Sign-up not open to them", "signin-failed": "Sign-in broke", "signin-expired": "Sign-in took too long", "signin-cancelled": "Changed their mind" };

// Every card the dashboard can show. The order here is the order it starts with.
const CARDS = {
  insights: { name: "What stands out", wide: true, on: true, draw: (c, p) => <Insights {...c} {...p} /> },
  figures: { name: "Main numbers", wide: true, on: true, draw: (c, p) => <Figures {...c} {...p} /> },
  rooms: { name: "Rooms opened", on: true, draw: ({ data, apps }, p) => <Bars {...p} series={apps} data={{ movie: data.now.daily.movie.room, music: data.now.daily.music.room }} names={data.names} /> },
  joins: { name: "People joining rooms", on: true, draw: ({ data, apps }, p) => <Bars {...p} series={apps} data={{ movie: data.now.daily.movie.join, music: data.now.daily.music.join }} names={data.names} /> },
  visits: { name: "Daily visitors", on: true, draw: ({ data }, p) => <Bars {...p} note={`People with an account, each counted once a day. ${WHOLE}`} series={VISIT_SERIES} data={data.now.daily} names={data.names} /> },
  connect: { name: "How guests connect", on: true, draw: ({ data }, p) => <Rows {...p} note="From opening the room to hearing or seeing something." since={data.since.report} rows={named([["connected-fast", "Under 4 seconds"], ["connected-okay", "4 to 10 seconds"], ["connected-slow", "Over 10 seconds"], ["connected-never", "Never connected", "#ff8f8a"]], data.now.report)} /> },
  clock: { name: "When people are here", wide: true, on: true, draw: ({ data }, p) => <Clock {...p} note="Rooms opened and people joining, by weekday and hour, in your time." clock={data.now.clock} /> },
  path: { name: "From room to company", on: true, draw: ({ data }, p) => <Rows {...p} note="How far rooms and their guests get." share={false} since={data.since.room} rows={[["Rooms opened", data.now.room], ["Rooms that had a guest", data.now.shared], ["Guests who came in", data.now.join], ["Guests who got connected", data.now.met]]} /> },
  features: { name: "What people use", on: true, draw: ({ data }, p) => <Rows {...p} share={false} since={data.since.report} rows={named([["film", "Films started"], ["subtitles", "Subtitles switched on"], ["song-file", "Songs from files"], ["song-youtube", "Songs from YouTube"], ["camera", "Cameras turned on"], ["mic", "Microphones turned on"]], data.now.report).filter((r) => r[1])} /> },
  kept: { name: "Who comes back", wide: true, on: true, draw: ({ data }, p) => <Cohorts {...p} note={`Of each week’s new accounts, the share that visited again in the weeks after. ${WHOLE}`} rows={cohorts(data.now.kept)} /> },
  refused: { name: "Turned away", draw: ({ data }, p) => <Rows {...p} note={`Why people couldn’t sign in or enter a room. ${WHOLE}`} since={data.since.refused} rows={ranked(data.now.refused, REFUSALS)} /> },
  signups: { name: "New accounts", draw: ({ data }, p) => <Bars {...p} note={WHOLE} series={[["signup", "New accounts", "#119aa6"]]} data={data.now.daily} names={data.names} /> },
  length: { name: "How long rooms last", draw: ({ data }, p) => <Rows {...p} since={data.since.length} rows={named([["0", "Under 10 minutes"], ["10", "10 to 30 minutes"], ["30", "30 to 90 minutes"], ["90", "Over 90 minutes"]], data.now.length)} /> },
  size: { name: "How full rooms get", draw: ({ data }, p) => <Rows {...p} note="The most people at once, the host included." since={data.since.size} rows={named([["1", "Host alone"], ["2", "Two people"], ["3", "Three or four"], ["5", "Five or more"]], data.now.size)} /> },
  devices: { name: "Devices people sign in with", draw: ({ data }, p) => <Rows {...p} note={WHOLE} since={data.since.device} rows={ranked(merged(data.now.device))} /> },
  errors: { name: "Server errors", draw: ({ data }, p) => <Rows {...p} note={`Where the server failed. ${WHOLE}`} since={data.since.error} color="#ff8f8a" rows={ranked(data.now.error)} /> },
};
const START = { days: 30, app: "both", alerts: DEFAULT_ALERTS, cards: Object.entries(CARDS).filter(([, c]) => c.on).map(([id, c]) => ({ id, wide: Boolean(c.wide) })) };
const tidy = (v) => ({ ...START, ...v, alerts: { ...DEFAULT_ALERTS, ...v?.alerts }, cards: (v?.cards ?? START.cards).filter((c) => CARDS[c.id]) });

export function Overview({ go }) {
  const [view, setView] = useState(null), [arranging, setArranging] = useState(false), [raw, setRaw] = useState(null), [error, setError] = useState(""), timer = useRef();
  const { data: overview } = useLoad("overview", 15_000), { data: health } = useLoad("health");
  useEffect(() => { api("/admin/view").then((d) => setView(tidy(d.view)), () => setView(START)); return () => clearTimeout(timer.current); }, []);
  const change = (patch) => {
    const next = { ...view, ...patch }; setView(next);
    clearTimeout(timer.current); timer.current = setTimeout(() => post("view", { view: next }).catch(() => toast.error("Your layout couldn’t be saved")), 600);
  };
  const days = view?.days;
  useEffect(() => {
    if (!days) return;
    let stale = false;
    const load = () => api(`/admin/stats?days=${days * 2 + 1}`).then((d) => { if (!stale) { setRaw(d); setError(""); } }, (e) => !stale && setError(e.status === 404 ? "Your admin access has timed out. Reload the page to sign in again." : e.message));
    load(); const every = setInterval(() => !document.hidden && load(), 60_000);
    return () => { stale = true; clearInterval(every); };
  }, [days]);
  const data = useMemo(() => raw && view && summarise(raw, view.days, view.app), [raw, view?.days, view?.app]); // eslint-disable-line

  if (!view || !data) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const ctx = { data, overview, health, alerts: view.alerts, go, apps: APP_SERIES.filter(([id]) => view.app === "both" || id === view.app) };
  const move = (i, by) => { const cards = [...view.cards], [card] = cards.splice(i, 1); cards.splice(i + by, 0, card); change({ cards }); };
  const hidden = Object.keys(CARDS).filter((id) => !view.cards.some((c) => c.id === id));
  const download = () => {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([csv(raw.rows)], { type: "text/csv" })), download: `scooch-totals-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return <>
    <div className="flex flex-wrap items-center gap-3">
      <Pick label="Time range" value={view.days} options={[[7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "A year"]]} onPick={(d) => change({ days: d })} />
      <Pick label="App" value={view.app} options={[["both", "Both apps"], ["movie", "Scooch"], ["music", "OpenGarage"]]} onPick={(app) => change({ app })} />
      <div className="sm:ml-auto flex gap-2"><button className={SMALL} onClick={download}>Download CSV</button>
        <button className={`${arranging ? "btn-main" : "btn-quiet"} !h-10 !px-4 text-sm`} aria-pressed={arranging} onClick={() => setArranging(!arranging)}>{arranging ? "Done" : "Customize"}</button></div>
    </div>
    <ErrorText>{error}</ErrorText>
    {arranging && <Pane className="mt-4" title="Make it yours" note="Move, widen or remove cards with the buttons on each one. Only you see this layout, on any device.">
      <p className="mt-4 mb-2 text-sm font-medium">Cards you can add</p>
      <div className="flex flex-wrap gap-2">{hidden.length ? hidden.map((id) => <button key={id} className={SMALL} onClick={() => change({ cards: [...view.cards, { id, wide: Boolean(CARDS[id].wide) }] })}><Icon name="plus" size={16} />{CARDS[id].name}</button>) : <p className="text-sm text-dim">They’re all on your dashboard.</p>}</div>
      <p className="mt-6 mb-2 text-sm font-medium">Warn me when</p>
      <div className="grid sm:grid-cols-2 gap-3">{[["connect", "Fewer guests connect than", "%", 50, 100], ["change", "A number changes by more than", "%", 5, 200], ["errors", "Server errors reach", "", 1, 1000], ["storage", "The database is fuller than", "%", 10, 100]].map(([id, label, unit, min, max]) => (
        <label key={id} className="flex items-center gap-3 text-sm"><span className="flex-1">{label}</span><input type="number" className="field !w-20 !h-10 tabular-nums" min={min} max={max} value={view.alerts[id]} onChange={(e) => e.target.value && change({ alerts: { ...view.alerts, [id]: Number(e.target.value) } })} /><span className="w-4 text-dim">{unit}</span></label>))}</div>
      <p className="mt-3 text-sm text-dim">Warnings show up here under “What stands out”. They aren’t sent by email.</p>
      <button className="mt-3 h-10 text-sm text-dim hover:text-ink" onClick={() => change({ cards: START.cards, alerts: DEFAULT_ALERTS })}>Put everything back as it was</button>
    </Pane>}
    <div className="mt-4 grid lg:grid-cols-2 gap-3">{view.cards.map(({ id, wide }, i) => {
      const tool = (label, icon, run, off) => <button key={label} className="icon-btn !size-9" title={label} aria-label={`${label}: ${CARDS[id].name}`} disabled={off} onClick={run}>{icon}</button>;
      const actions = arranging && <div className="flex">{[
        tool("Earlier", <span className="rotate-90"><Icon name="down" size={18} /></span>, () => move(i, -1), i === 0), tool("Later", <span className="-rotate-90"><Icon name="down" size={18} /></span>, () => move(i, 1), i === view.cards.length - 1),
        tool(wide ? "Narrower" : "Wider", <Icon name="shape" size={18} />, () => change({ cards: view.cards.map((c) => c.id === id ? { ...c, wide: !wide } : c) })), tool("Remove", <Icon name="close" size={18} />, () => change({ cards: view.cards.filter((c) => c.id !== id) }))]}</div>;
      return <div key={id} data-card={id} className={`min-w-0 [&>section]:h-full ${wide ? "lg:col-span-2" : ""}`}>{CARDS[id].draw(ctx, { title: CARDS[id].name, actions })}</div>;
    })}</div>
    <p className="mt-8 text-sm text-dim max-w-[75ch] text-pretty">These are totals. They say how often something happened, never what was played or who did it.</p>
  </>;
}

const LEVEL = { bad: ["Problem", "text-bad"], warn: ["Look at this", "text-warn"], info: ["Good to know", "text-dim"], good: ["Going well", "text-good"] };
const TABS = { rooms: "Open Rooms", controls: "Open Controls", system: "Open System" };
function Insights({ title, actions, data, overview, health, alerts, go }) {
  const [all, setAll] = useState(false), found = insights({ data, overview, health, alerts }), shown = all ? found : found.slice(0, 4);
  return <Pane title={title} actions={actions}>
    {!found.length && <p className="mt-2 text-dim max-w-[60ch] text-pretty">Nothing needs your attention. There isn’t enough to go on yet for trends either: each one waits until there are a handful of visits behind it.</p>}
    <ul className="mt-2 grid md:grid-cols-2 gap-x-10">{shown.map((x) => <li key={x.title} className="border-t border-line first:border-t-0 md:[&:nth-child(2)]:border-t-0 py-4">
      <p className={`text-sm ${LEVEL[x.level][1]}`}>{LEVEL[x.level][0]}</p><p className="mt-0.5 font-medium text-pretty">{x.title}</p><p className="mt-1 text-sm text-dim text-pretty max-w-[55ch]">{x.why}</p>
      {x.go && <button className="mt-1 h-9 text-sm underline underline-offset-4 hover:no-underline" onClick={() => go(x.go)}>{TABS[x.go]}</button>}</li>)}</ul>
    {found.length > 4 && <button className="h-10 text-sm text-dim hover:text-ink" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${found.length - 4} more`}</button>}
  </Pane>;
}

function Figures({ title, actions, data, overview }) {
  const { now, before, days } = data, both = (k) => data.app === "both" ? now.daily.movie[k].map((v, i) => v + now.daily.music[k][i]) : now.daily[data.app][k];
  const inside = overview?.rooms.reduce((n, r) => n + r.people, 0);
  const items = [
    ["In rooms right now", inside ?? "–", null, null, overview && ((n) => `${n} ${n === 1 ? "room" : "rooms"} in use`)(overview.rooms.filter((r) => r.live).length)],
    ["Rooms opened", now.room, before.room, both("room"), null, "room"], ["People joining", now.join, before.join, both("join"), null, "join"],
    ["Hours together", now.hours, before.hours, now.daily.hours, null, "minutes"],
    ["New accounts", now.signup, before.signup, now.daily.signup, overview && `${overview.users.toLocaleString()} in total`, "signup"],
    ["Visitors a day", now.visits / days, before.visits / days, now.daily.fresh.map((v, i) => v + now.daily.back[i]), null, "active"],
    ["Guests who connect", now.reach == null ? "–" : `${Math.round(now.reach)}%`, null, now.daily.met, now.tried ? `${Math.round(now.met)} of ${Math.round(now.tried)}` : "Nobody has tried yet"],
    ["Most people at once", now.peak, before.peak, null, null, "peak"]];
  return <section aria-label={title}>{actions && <div className="mb-2 flex items-center justify-between pl-2"><p className="text-lg font-medium">{title}</p>{actions}</div>}
    <dl className="grid grid-cols-2 md:grid-cols-4 gap-3">{items.map(([label, n, old, line, note, event]) => {
      const by = event && data.comparable(event) && old ? Math.round(((n - old) / old) * 100) : null;
      return <div key={label} className="glass flex flex-col rounded-[20px] p-5"><dt className="text-sm text-dim">{label}</dt>
        <dd className="mt-2 display text-4xl">{typeof n === "number" ? n.toLocaleString([], { maximumFractionDigits: n < 10 && n % 1 ? 1 : 0 }) : n}</dd>
        <dd className="mt-2 min-h-5 text-sm text-dim">{by != null ? <><span className={by > 0 ? "text-good" : by < 0 ? "text-warn" : ""}>{by > 0 ? "Up" : by < 0 ? "Down" : "Same as"}{by ? ` ${Math.abs(by)}%` : ""}</span>{by ? " on the " : " the "}{days} days before</> : note}</dd>
        {line && <dd className="mt-auto pt-3"><Spark values={line} /></dd>}</div>;
    })}</dl></section>;
}
