"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "@/lib/account";
import { api } from "@/lib/api";
import { Analytics } from "./Analytics";
import { Check } from "./Room";
import { Centered, ErrorText, Logo, Spinner } from "./ui";

const post = (path, body) => api(`/admin/${path}`, { method: "POST", body: body ?? {} });
const ago = (seconds) => seconds < 90 ? "just now" : seconds < 5400 ? `${Math.round(seconds / 60)} min ago` : seconds < 129600 ? `${Math.round(seconds / 3600)} hours ago` : `${Math.round(seconds / 86400)} days ago`;
export const APPS = { movie: "Scooch", music: "OpenGarage" };

export default function Admin() {
  const account = useAccount();
  const [tab, setTab] = useState("now");
  if (!account.required) return <Centered title="Turn on login first"><p className="text-dim">The admin page needs to know who you are. Set up Google or Yahoo sign-in and add your address to ADMIN_EMAILS.</p></Centered>;
  if (!account.user?.admin) return <Centered title="There’s nothing here"><p className="text-dim">This page doesn’t exist, or isn’t meant for the account you’re using.</p><a className="btn-main" href="/">Back to start</a></Centered>;
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 pb-20">
      <header className="h-16 flex items-center gap-4"><Logo /><span className="text-dim">Admin</span></header>
      <div role="tablist" className="flex gap-1 border-b border-line mb-8">
        {[["now", "Right now"], ["numbers", "Analytics"], ["people", "People"], ["site", "Site"]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`px-3 h-11 font-semibold transition-colors ${tab === id ? "shadow-[inset_0_-2px_0_#fff]" : "text-dim hover:text-ink"}`}>{label}</button>))}
      </div>
      {{ now: <Now />, numbers: <Analytics />, people: <People />, site: <Site /> }[tab]}
    </div>
  );
}

function useLoad(path, every) {
  const [data, setData] = useState(null), [error, setError] = useState(""), latest = useRef(0);
  const load = useCallback(() => {
    const turn = ++latest.current, last = (fn) => (value) => turn === latest.current && fn(value); // a slow answer must not replace a newer one
    return api(`/admin/${path}`).then(last((d) => { setData(d); setError(""); }), last((e) => setError(e.message)));
  }, [path]);
  useEffect(() => {
    load();
    if (!every) return;
    const timer = setInterval(() => { if (!document.hidden) load(); }, every);
    return () => clearInterval(timer);
  }, [load, every]);
  return { data, error, load, setError };
}

function Now() {
  const { data, error, load, setError } = useLoad("overview", 15_000);
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const live = data.rooms.filter((r) => r.live), people = live.reduce((n, r) => n + r.people, 0);
  const close = (room) => confirm(`Close “${room.name}” for everyone in it?`) && post(`rooms/${room.code}/close`).then(load, (e) => setError(e.message));
  return <>
    <h1 className="text-3xl font-semibold">{live.length ? `${people} ${people === 1 ? "person" : "people"} in ${live.length} ${live.length === 1 ? "room" : "rooms"}` : "Nobody is in a room"}</h1>
    <p className="mt-1 text-dim">{data.users} {data.users === 1 ? "account" : "accounts"} in total. You can see that rooms exist, not what happens inside them.</p>
    <div className="mt-3"><ErrorText>{error}</ErrorText></div>
    <div className="mt-6 overflow-x-auto"><table className="w-full text-left">
      <thead className="text-sm text-dim"><tr>{["Room", "App", "Host", "People", "Opened", ""].map((h) => <th key={h} className="font-medium pb-2 pr-4">{h}</th>)}</tr></thead>
      <tbody>{data.rooms.map((r) => (
        <tr key={r.code} className={`border-t border-line ${r.live ? "" : "text-dim"}`}>
          <td className="py-2.5 pr-4 font-medium max-w-56 truncate">{r.name}</td><td className="pr-4 whitespace-nowrap">{APPS[r.kind]}</td>
          <td className="pr-4">{r.host}<span className="block text-sm text-dim">{r.email}</span></td>
          <td className="pr-4 tabular-nums">{r.live ? r.people : "Empty"}</td><td className="pr-4 whitespace-nowrap">{ago(data.now - r.created_at)}</td>
          <td className="text-right"><button className="btn-quiet !h-9 !px-3 text-sm" onClick={() => close(r)}>Close</button></td>
        </tr>))}</tbody></table></div>
    {!data.rooms.length && <p className="py-6 text-dim">No rooms are open.</p>}
  </>;
}

function People() {
  const [search, setSearch] = useState("");
  const { data, error, load, setError } = useLoad(`users?search=${encodeURIComponent(search)}`);
  const block = (u) => (u.blocked || confirm(`Block ${u.email}? They're signed out, removed from every room, and can't come back until you unblock them.`)) &&
    post(`users/${u.id}/block`, { blocked: !u.blocked }).then(load, (e) => setError(e.message));
  return <>
    <input className="field max-w-sm" type="search" aria-label="Find someone" placeholder="Find by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
    <div className="mt-3"><ErrorText>{error}</ErrorText></div>
    <ul className="mt-4">{data?.users.map((u) => (
      <li key={u.id} className="flex items-center gap-4 py-2.5 border-t border-line">
        <div className="flex-1 min-w-0"><p className="truncate font-medium">{u.name}{u.blocked && <span className="ml-2 text-sm text-bad">Blocked</span>}</p><p className="truncate text-sm text-dim">{u.email}</p></div>
        <p className="hidden sm:block text-sm text-dim">Last signed in {ago(Date.now() / 1000 - u.last_login)}</p>
        <button className="btn-quiet !h-9 !px-3 text-sm" onClick={() => block(u)}>{u.blocked ? "Unblock" : "Block"}</button>
      </li>))}</ul>
    {data && !data.users.length && <p className="py-6 text-dim">{search ? "Nobody matches that." : "No accounts yet."}</p>}
  </>;
}

function Site() {
  const { data, error } = useLoad("overview");
  const [form, setForm] = useState(null), [message, setMessage] = useState("");
  useEffect(() => { if (data) setForm(data.site); }, [data]);
  if (!form) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const change = (patch) => { setForm({ ...form, ...patch }); setMessage(""); };
  const save = async (e) => { e.preventDefault(); try { setForm(await post("site", form)); setMessage("Saved"); } catch (err) { setMessage(err.message); } };
  return (
    <form onSubmit={save} className="max-w-lg space-y-6">
      <Check label="Scooch" note="People can open new movie rooms" checked={form.movie} onChange={(e) => change({ movie: e.target.checked })} />
      <Check label="OpenGarage" note="People can open new music rooms" checked={form.music} onChange={(e) => change({ music: e.target.checked })} />
      <p className="text-sm text-dim">Switching an app off leaves rooms that are already open alone.</p>
      <label className="block"><span className="block mb-1.5 text-sm font-medium">Notice for everyone</span>
        <input className="field" maxLength={200} placeholder="Down for an hour tonight at 9" value={form.notice} onChange={(e) => change({ notice: e.target.value })} />
        <span className="block mt-1.5 text-sm text-dim">Shown at the top of the start pages. Leave empty for none.</span></label>
      <div className="flex items-center gap-4"><button className="btn-main">Save</button><span role="status" className="text-sm text-dim">{message}</span></div>
    </form>
  );
}
