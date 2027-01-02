"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { FREE_BYTES } from "@/lib/insights";
import { ago } from "@/lib/utils";
import { ErrorText, Spinner } from "../base";
import { Pane, SMALL, useLoad } from "./parts";

const size = (b) => b == null ? "Not known here" : b < 1e6 ? `${Math.round(b / 1000)} KB` : b < 1e9 ? `${(b / 1e6).toFixed(1)} MB` : `${(b / 1e9).toFixed(2)} GB`;
const COLORS = { good: "text-good", warn: "text-warn", bad: "text-bad", off: "text-dim" };

export function System() {
  const { data: h, error, load } = useLoad("health", 30_000), [log, setLog] = useState(null), [more, setMore] = useState(false), [trouble, setTrouble] = useState("");
  const read = (before) => api(`/admin/log${before ? `?before=${before}` : ""}`).then((d) => { setLog((old) => ({ now: d.now, rows: before ? [...old.rows, ...d.log] : d.log })); setMore(d.log.length === 50); }, (e) => setTrouble(e.message));
  useEffect(() => { read(); }, []);
  if (!h) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const full = h.database_bytes == null ? null : (h.database_bytes / FREE_BYTES) * 100;
  const checks = [
    ["Database", h.database_ms < 100 ? "good" : h.database_ms < 400 ? "warn" : "bad", `Answers in ${h.database_ms} ms`, h.database_ms < 100 ? "Quick" : "Slower than usual. It may have just woken up."],
    ["Storage", full == null ? "off" : full < 70 ? "good" : full < 90 ? "warn" : "bad", size(h.database_bytes), full == null ? "Only the live site can say" : `${full < 1 ? "Under 1" : Math.round(full)}% of the 1 GB on Neon’s free plan`],
    ["Sign-in", h.login.length ? "good" : "bad", h.login.length ? h.login.map((x) => x[0].toUpperCase() + x.slice(1)).join(" and ") : "Switched off", h.login.length ? "Its key and secret are set in Vercel" : "Set the Google key and secret in Vercel"],
    ["Relay", h.relay ? "good" : "warn", h.relay ? "Set up" : "None", h.relay ? "Helps people on strict networks" : "People on strict networks may not connect"],
    ["YouTube playlists", h.youtube ? "good" : "off", h.youtube ? "Set up" : "Not set up", h.youtube ? "People can browse their own" : "Pasting links works without it"],
    ["Version", "off", h.version ?? "On this computer", h.change?.split("\n")[0] ?? "Not published"],
  ];
  return <>
    <Pane title="Is everything working?" actions={<button className={SMALL} onClick={load}>Check again</button>}><ErrorText>{error}</ErrorText>
      <dl className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-x-10">{checks.map(([name, tone, value, note]) => <div key={name} className="border-t border-line py-4"><dt className="text-sm text-dim">{name}</dt><dd className="mt-0.5 flex items-center gap-2 text-lg"><span aria-hidden="true" className={`text-[0.6rem] ${COLORS[tone]}`}>●</span>{value}</dd><dd className="text-sm text-dim text-pretty">{note}</dd></div>)}</dl></Pane>
    <div className="mt-3 grid lg:grid-cols-[1fr_2fr] gap-3 items-start">
      <div className="grid gap-3"><Pane title="What the database holds"><dl className="mt-3 text-sm">{[["users", "Accounts"], ["sessions", "Signed-in devices"], ["rooms", "Rooms"], ["people", "People in rooms"], ["signals", "Connection messages waiting"], ["stats", "Hourly totals"], ["log", "Admin actions"]].map(([id, name]) => <div key={id} className="flex justify-between border-t border-line py-2.5"><dt>{name}</dt><dd className="tabular-nums">{h.rows[id].toLocaleString()}</dd></div>)}</dl></Pane>
        <Pane title="Admins" note="Change this list in Vercel, under ADMIN_EMAILS."><ul className="mt-3 text-sm">{h.admins.map((a) => <li key={a} className="border-t border-line py-2.5 break-words">{a}</li>)}</ul></Pane></div>
      <Pane title="What admins did" note="Every change made from these pages."><ErrorText>{trouble}</ErrorText>
        <ul className="mt-3 text-sm">{log?.rows.map((r) => <li key={r.id} className="flex gap-4 border-t border-line py-2.5"><div className="min-w-0 flex-1"><p className="break-words"><span className="inline-block first-letter:uppercase">{r.action}</span> {r.target}</p>{r.detail && <p className="text-dim break-words">{r.detail}</p>}<p className="text-dim">{r.admin}</p></div><time className="shrink-0 text-dim" title={new Date(r.at * 1000).toLocaleString()}>{ago(log.now - r.at)}</time></li>)}</ul>
        {log && !log.rows.length && <p className="border-t border-line py-6 text-dim">Nothing yet. The first thing you change shows up here.</p>}
        {more && <button className={`mt-3 ${SMALL}`} onClick={() => read(log.rows.at(-1).at)}>Show older</button>}</Pane>
    </div>
  </>;
}
