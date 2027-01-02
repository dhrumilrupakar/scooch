"use client";
import NumberFlow from "@number-flow/react";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { ErrorText, Spinner } from "./base";

const SERIES = [["movie", "Scooch", "#6366f1"], ["music", "OpenGarage", "#d97a1c"]];
const RANGES = [[7, "7 days"], [30, "30 days"], [90, "90 days"]];
const day = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function Analytics() {
  const [days, setDays] = useState(30), [rows, setRows] = useState(null), [error, setError] = useState("");
  useEffect(() => { api(`/admin/stats?days=${days + 1}`).then((d) => { setRows(d.rows); setError(""); }, (e) => setError(e.message)); }, [days]);

  const view = useMemo(() => {
    if (!rows) return null;
    const labels = Array.from({ length: days }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (days - 1 - i)); return d; });
    const index = new Map(labels.map((d, i) => [day(d), i]));
    const blank = (n) => ({ movie: Array(n).fill(0), music: Array(n).fill(0) });
    const rooms = blank(days), joins = blank(days), hours = blank(24), total = { room: 0, join: 0, signup: 0, minutes: 0 };
    for (const { hour, event, kind, n } of rows) { // hours are stored in UTC and shown in your own time
      const at = new Date(`${hour}:00:00Z`), i = index.get(day(at));
      if (i == null) continue;
      total[event] = (total[event] ?? 0) + n;
      if (event === "room") rooms[kind][i] += n;
      if (event === "join") joins[kind][i] += n;
      if (event === "room" || event === "join") hours[kind][at.getHours()] += n;
    }
    const names = labels.map((d) => d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }));
    const clock = Array.from({ length: 24 }, (_, h) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" }));
    return { rooms, joins, hours, total, names, clock };
  }, [rows, days]);

  if (!view) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const { total } = view;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div role="group" aria-label="Time range" className="flex rounded-[10px] bg-white/8 p-1">{RANGES.map(([n, label]) => (
        <button key={n} aria-pressed={days === n} onClick={() => setDays(n)} className={`rounded-[8px] px-3.5 h-10 text-sm font-medium transition-colors ${days === n ? "bg-white/18" : "text-dim hover:text-ink"}`}>{label}</button>))}</div>
      <p className="flex gap-5 text-sm">{SERIES.map(([id, name, color]) => <span key={id} className="flex items-center gap-2"><span className="size-2.5 rounded-[2px]" style={{ background: color }} />{name}</span>)}</p>
    </div>
    <dl className="mt-8 grid grid-cols-2 md:grid-cols-4 gap-px overflow-hidden rounded-2xl bg-line">{[["Rooms opened", total.room], ["People who joined", total.join], ["New accounts", total.signup], ["Hours of company", total.minutes / 60]].map(([label, n]) => (
      <div key={label} className="bg-panel p-4 sm:p-6"><dd className="wide text-4xl sm:text-5xl font-semibold"><NumberFlow value={Math.round(n)} /></dd><dt className="mt-1 text-sm text-dim">{label}</dt></div>))}</dl>
    {total.room + total.join === 0
      ? <p className="mt-12 text-dim">Nothing to draw yet. Counting started when this page was added.</p>
      : <div className="mt-10 space-y-12">
        <Bars title="Rooms opened each day" data={view.rooms} names={view.names} />
        <Bars title="People joining each day" data={view.joins} names={view.names} />
        <Bars title="Busiest hours, in your time" note="Rooms opened and people joining, added up by hour" data={view.hours} names={view.clock} />
      </div>}
    <p className="mt-10 text-sm text-dim">Only totals are counted, never who did what. Hours are added when a room closes.</p>
  </>;
}

function Bars({ title, note, data, names }) {
  const [at, setAt] = useState(null), [table, setTable] = useState(false);
  const count = names.length, sums = names.map((_, i) => data.movie[i] + data.music[i]);
  const most = Math.max(...sums), step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500, 5000].find((s) => most / s <= 4) ?? Math.ceil(most / 4), top = Math.max(step, Math.ceil(most / step) * step);
  const every = Math.ceil(count / 7), ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  return (
    <figure>
      <figcaption className="flex items-baseline gap-4"><h2 className="text-lg font-semibold flex-1">{title}{note && <span className="block text-sm font-normal text-dim" style={{ fontStretch: "100%", letterSpacing: 0 }}>{note}</span>}</h2>
        <button className="h-10 px-2 text-sm text-dim hover:text-ink" onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</button></figcaption>
      {table ? <div className="mt-3 max-h-72 overflow-y-auto"><table className="w-full text-sm tabular-nums text-left"><thead className="text-dim"><tr><th className="font-medium py-1">When</th>{SERIES.map(([id, n]) => <th key={id} className="font-medium">{n}</th>)}</tr></thead>
        <tbody>{names.map((n, i) => <tr key={n} className="border-t border-line"><td className="py-1">{n}</td><td>{data.movie[i]}</td><td>{data.music[i]}</td></tr>)}</tbody></table></div>
      : <div className="relative mt-4 h-52 pl-9 pb-6" onPointerLeave={() => setAt(null)}>
        <div className="relative h-full">
          {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-white/8" style={{ bottom: `${(t / top) * 100}%` }}><span className="absolute -left-9 w-7 text-right -translate-y-1/2 text-xs text-dim tabular-nums">{t.toLocaleString()}</span></div>)}
          <div className="absolute inset-0 flex">{names.map((name, i) => (
            <div key={name} className={`relative flex-1 flex justify-center items-end ${at === i ? "bg-white/6" : ""}`} onPointerEnter={() => setAt(i)}>
              <div className="w-[70%] max-w-6 h-full flex flex-col justify-end gap-[2px]">
                {[...SERIES].reverse().map(([id, , color]) => data[id][i] > 0 && <div key={id} className="first:rounded-t-[4px]" style={{ height: `calc(${(data[id][i] / top) * 100}% - 1px)`, background: color }} />)}
              </div>
              {i % every === 0 && <span className="absolute top-full mt-1.5 text-xs text-dim whitespace-nowrap">{name.replace(/^\w+, /, "")}</span>}
            </div>))}</div>
          {at != null && <div role="status" className="absolute z-10 -top-2 rounded-md bg-raised px-3 py-2 text-sm shadow-[0_8px_24px_#00000099] pointer-events-none whitespace-nowrap" style={{ left: `${((at + 0.5) / count) * 100}%`, transform: `translateX(${at > count / 2 ? "calc(-100% - 14px)" : "14px"})` }}>
            <p className="font-medium">{names[at]}</p>{SERIES.map(([id, n, color]) => <p key={id} className="flex items-center gap-2 text-dim"><span className="size-2 rounded-[2px]" style={{ background: color }} />{n}<span className="ml-auto pl-4 text-ink tabular-nums">{data[id][at]}</span></p>)}</div>}
        </div></div>}
    </figure>
  );
}
