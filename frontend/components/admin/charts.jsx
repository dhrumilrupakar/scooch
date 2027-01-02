"use client";
import { useState } from "react";
import { clockHour, weekday } from "@/lib/insights";
import { Pane } from "./parts";

export const APP_SERIES = [["movie", "Scooch", "#119aa6"], ["music", "OpenGarage", "#c4703a"]];
export const VISIT_SERIES = [["back", "Came back", "#a8892f"], ["fresh", "First day", "#8b7bd8"]];
const LINK = "h-10 px-2 text-sm text-dim hover:text-ink";
export const Nothing = ({ since }) => <p className="mt-5 pb-2 text-dim text-pretty">{since ? "Nothing counted in this period." : "Nothing counted yet. It fills in as people use the site."}</p>;

export function Bars({ title, note, series, data, names, actions }) {
  const [at, setAt] = useState(null), [table, setTable] = useState(false);
  const count = names.length, sums = names.map((_, i) => series.reduce((n, [id]) => n + data[id][i], 0));
  const most = Math.max(...sums), step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500, 5000].find((s) => most / s <= 4) ?? Math.ceil(most / 4), top = Math.max(step, Math.ceil(most / step) * step);
  const every = Math.ceil(count / 6), ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  return (
    <Pane title={title} note={note} actions={<>{actions}{most > 0 && <button className={LINK} onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</button>}</>}>
      {series.length > 1 && <p className="mt-1 flex flex-wrap gap-x-5 text-sm text-dim">{series.map(([id, name, color]) => <span key={id} className="flex items-center gap-2"><span className="size-2.5 rounded-[2px]" style={{ background: color }} />{name}</span>)}</p>}
      {!most ? <Nothing since /> : table ? <div className="mt-3 max-h-60 overflow-y-auto"><table className="w-full text-sm tabular-nums text-left"><thead className="text-dim"><tr><th className="font-medium py-1">When</th>{series.map(([id, n]) => <th key={id} className="font-medium">{n}</th>)}</tr></thead>
        <tbody>{names.map((n, i) => <tr key={n} className="border-t border-line"><td className="py-1">{n}</td>{series.map(([id]) => <td key={id}>{data[id][i]}</td>)}</tr>)}</tbody></table></div>
      : <div className="relative mt-5 h-48 pl-9 pb-6" onPointerLeave={() => setAt(null)}>
        <div className="relative h-full">
          {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-white/8" style={{ bottom: `${(t / top) * 100}%` }}><span className="absolute -left-9 w-7 text-right -translate-y-1/2 text-xs text-dim tabular-nums">{t.toLocaleString()}</span></div>)}
          <div className="absolute inset-0 flex">{names.map((name, i) => (
            <div key={name} className={`relative flex-1 flex justify-center items-end ${at === i ? "bg-white/6" : ""}`} onPointerEnter={() => setAt(i)}>
              <div className="w-[70%] max-w-6 h-full flex flex-col justify-end gap-[2px]">
                {[...series].reverse().map(([id, , color]) => data[id][i] > 0 && <div key={id} className="first:rounded-t-[4px]" style={{ height: `calc(${(data[id][i] / top) * 100}% - 1px)`, background: color }} />)}
              </div>
              {i % every === 0 && <span className="absolute top-full mt-1.5 text-xs text-dim whitespace-nowrap">{name.replace(/^\w+, |^Week of /, "")}</span>}
            </div>))}</div>
          {at != null && <div role="status" className="absolute z-10 -top-2 glass-deep rounded-[14px] px-4 py-2.5 text-sm pointer-events-none whitespace-nowrap" style={{ left: `${((at + 0.5) / count) * 100}%`, transform: `translateX(${at > count / 2 ? "calc(-100% - 14px)" : "14px"})` }}>
            <p className="font-medium">{names[at]}</p>{series.map(([id, n, color]) => <p key={id} className="flex items-center gap-2 text-dim"><span className="size-2 rounded-[2px]" style={{ background: color }} />{n}<span className="ml-auto pl-4 text-ink tabular-nums">{data[id][at]}</span></p>)}</div>}
        </div></div>}
    </Pane>);
}

// Named amounts, longest first unless they have an order of their own.
export function Rows({ title, note, rows, color = "#119aa6", share = true, since, actions }) {
  const total = rows.reduce((n, r) => n + r[1], 0), most = Math.max(...rows.map((r) => r[1]), 1);
  return <Pane title={title} note={note} actions={actions}>{!total ? <Nothing since={since} /> : <ul className="mt-4 space-y-3">{rows.map(([name, n, tint]) => (
    <li key={name}><p className="flex gap-4 text-sm"><span className="min-w-0 flex-1 truncate" title={name}>{name}</span><span className="tabular-nums">{Math.round(n).toLocaleString()}</span>{share && <span className="w-10 text-right text-dim tabular-nums">{Math.round((n / total) * 100)}%</span>}</p>
      <div className="mt-1.5 h-2"><div className="h-full min-w-0.5 rounded-r-[4px]" style={{ width: `${(n / most) * 100}%`, background: n ? tint ?? color : "#ffffff24" }} /></div></li>))}</ul>}</Pane>;
}

export function Clock({ title, note, clock, actions }) {
  const [at, setAt] = useState(null), most = Math.max(...clock.flat());
  return <Pane title={title} note={note} actions={actions}>{!most ? <Nothing since /> : <div className="relative mt-5 text-xs text-dim" onPointerLeave={() => setAt(null)}>
    <div role="table" aria-label={title} className="grid gap-[2px] sm:gap-[3px]" style={{ gridTemplateColumns: "2.4rem repeat(24, minmax(0, 1fr))" }}>{clock.map((row, d) => <div key={d} role="row" className="contents">
      <span role="rowheader" className="self-center">{weekday(d).slice(0, 3)}</span>
      {row.map((n, h) => <span key={h} role="cell" aria-label={`${weekday(d)} ${clockHour(h)}: ${n}`} onPointerEnter={() => setAt([d, h])} className={`h-6 sm:h-7 rounded-[3px] ${at?.[0] === d && at[1] === h ? "outline outline-1 outline-ink" : ""}`} style={{ background: n ? `color-mix(in oklab, #1fb6c4 ${Math.round(22 + (n / most) * 78)}%, #0b1012)` : "#ffffff0a" }} />)}</div>)}
      <span />{Array.from({ length: 24 }, (_, h) => <span key={h} className="whitespace-nowrap pt-1">{h % 6 === 0 ? clockHour(h) : ""}</span>)}</div>
    <p role="status" className="mt-3 flex items-center gap-2 text-sm">{at ? <span className="text-ink">{weekday(at[0])}, {clockHour(at[1])}: {clock[at[0]][at[1]]}</span> : <>Fewer<span className="h-2 w-24 rounded-[2px]" style={{ background: "linear-gradient(90deg, color-mix(in oklab, #1fb6c4 22%, #0b1012), #1fb6c4)" }} />More, up to {most} in one hour</>}</p>
  </div>}</Pane>;
}

export function Cohorts({ title, note, rows, actions }) {
  const weeks = Math.min(8, Math.max(1, ...rows.map((r) => r.weeks)));
  return <Pane title={title} note={note} actions={actions}>{!rows.length ? <Nothing /> : <div className="mt-4 overflow-x-auto"><table className="w-full text-sm tabular-nums"><thead className="text-dim"><tr className="text-left"><th className="py-1.5 pr-4 font-medium">Signed up in the week of</th><th className="pr-4 font-medium">People</th>{Array.from({ length: weeks }, (_, i) => <th key={i} className="px-1 text-center font-medium whitespace-nowrap">{i + 1} wk</th>)}</tr></thead>
    <tbody>{rows.slice(0, 10).map((r) => <tr key={r.start} className="border-t border-line"><td className="py-1.5 pr-4 whitespace-nowrap">{r.start.toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" })}</td><td className="pr-4">{r.size}</td>
      {Array.from({ length: weeks }, (_, i) => { const due = i + 1 <= r.weeks, part = Math.min(100, Math.round(((r.row[i + 1] ?? 0) / r.size) * 100)); return <td key={i} className="p-0.5 text-center"><span className={`block rounded-[4px] py-1 ${due ? "" : "text-transparent"}`} style={due ? { background: `color-mix(in oklab, #119aa6 ${part * 0.8}%, #ffffff0a)` } : undefined}>{due ? `${part}%` : "–"}</span></td>; })}</tr>)}</tbody></table></div>}</Pane>;
}

export const Spark = ({ values }) => {
  const most = Math.max(...values, 1), w = 100 / values.length;
  return <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true" className="h-6 w-full">{values.map((v, i) => <rect key={i} x={i * w + w * 0.12} width={w * 0.76} y={24 - Math.max(v ? 2 : 0.8, (v / most) * 24)} height={Math.max(v ? 2 : 0.8, (v / most) * 24)} fill={v ? "#8fb5b8" : "#ffffff24"} />)}</svg>;
};
