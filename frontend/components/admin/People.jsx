"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ago } from "@/lib/utils";
import { Confirm, ErrorText, Initial } from "../base";
import { APPS, Pane, Pick, SMALL, Select, Sheet, post, useLoad } from "./parts";

const until = (t) => t ? `until ${new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "until you unblock them";

export function People() {
  const [search, setSearch] = useState(""), [show, setShow] = useState("all"), [order, setOrder] = useState("login"), [page, setPage] = useState(0), [open, setOpen] = useState(null);
  useEffect(() => setPage(0), [search, show, order]);
  const { data, error, load } = useLoad(`users?${new URLSearchParams({ search, show, order, skip: page * 50 })}`);
  return <>
    <div className="flex flex-wrap items-center gap-3">
      <input className="field !w-64 !h-10 !rounded-full !text-sm" type="search" aria-label="Find someone" placeholder="Find by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
      <Pick label="Which accounts" value={show} options={[["all", "Everyone"], ["here", "Here today"], ["new", "New this week"], ["blocked", "Blocked"]]} onPick={setShow} />
      <Select label="Sort by" className="sm:ml-auto" value={order} options={[["login", "Latest sign-in"], ["seen", "Last here"], ["new", "Newest account"], ["name", "Name"]]} onChange={setOrder} />
    </div>
    <Pane className="mt-4" title={data ? `${data.total.toLocaleString()} ${data.total === 1 ? "account" : "accounts"}` : "Accounts"}><ErrorText>{error}</ErrorText>
      <ul className="mt-4">{data?.users.map((u) => (
        <li key={u.id} className="flex items-center gap-4 border-t border-line py-3">
          <Initial name={u.name} className="size-10" />
          <div className="min-w-0 flex-1"><p className="truncate font-medium">{u.name}{u.admin && <span className="ml-2 text-sm font-normal text-dim">Admin</span>}{u.blocked && <span className="ml-2 text-sm text-bad">Blocked</span>}</p><p className="truncate text-sm text-dim">{u.email}</p></div>
          <p className="hidden sm:block text-right text-sm text-dim">{u.blocked ? `Blocked ${until(u.blocked_until)}` : u.last_seen ? `Here ${ago(data.now - u.last_seen)}` : `Signed in ${ago(data.now - u.last_login)}`}<span className="block">{u.devices ? `On ${u.devices} ${u.devices === 1 ? "device" : "devices"}` : "Signed out"}</span></p>
          <button className={SMALL} aria-label={`Manage ${u.name}`} onClick={() => setOpen(u.id)}>Manage</button>
        </li>))}</ul>
      {data && !data.users.length && <p className="border-t border-line py-8 text-dim">{search || show !== "all" ? "Nobody matches that." : "No accounts yet. People appear here once they sign in."}</p>}
      {data && data.total > 50 && <div className="flex items-center justify-between border-t border-line pt-4 text-sm text-dim"><button className={SMALL} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>{page * 50 + 1} to {Math.min(data.total, page * 50 + 50)}<button className={SMALL} disabled={(page + 1) * 50 >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>}
    </Pane>
    {open && <Person id={open} onClose={() => { setOpen(null); load(); }} />}
  </>;
}

function Person({ id, onClose }) {
  const { data: u, error, load } = useLoad(`users/${id}`), [asking, setAsking] = useState(null), [hours, setHours] = useState("0"), [reason, setReason] = useState("");
  useEffect(() => { if (error && !u) { toast(error); onClose(); } }, [error]); // eslint-disable-line
  if (!u) return null;
  const say = (text) => { toast.success(text); load(); };
  return <Sheet open onClose={onClose} title={u.name} note={u.email}>
    <dl className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">{[["Account made", ago(u.now - u.created_at)], ["Last signed in", ago(u.now - u.last_login)], ["Last here", u.last_seen ? ago(u.now - u.last_seen) : "–"], ["Signs in with", u.provider === "yahoo" ? "Yahoo" : "Google"]].map(([k, v]) => <div key={k}><dt className="text-dim">{k}</dt><dd className="mt-0.5">{v}</dd></div>)}</dl>
    {u.blocked && <p className="mt-5 rounded-[14px] bg-white/6 px-4 py-3 text-sm"><span className="text-bad">Blocked</span> {until(u.blocked_until)}{u.block_reason && `. Reason: ${u.block_reason}`}</p>}
    {u.rooms.length > 0 && <><h3 className="mt-7 font-medium">In a room now</h3><ul className="mt-2">{u.rooms.map((r) => <li key={r.code} className="border-t border-line py-2.5">{r.name}<span className="block text-sm text-dim">{APPS[r.kind]}, {r.role === "host" ? "hosting" : "as a guest"}</span></li>)}</ul></>}
    <h3 className="mt-7 font-medium">Signed in on</h3>
    <ul className="mt-2">{u.devices.map((d) => <li key={d.id} className="flex justify-between gap-4 border-t border-line py-2.5">{d.device}<span className="text-sm text-dim">Used {ago(u.now - d.last_used)}</span></li>)}{!u.devices.length && <li className="border-t border-line py-2.5 text-dim">No device</li>}</ul>
    {u.devices.length > 0 && <button className={`mt-2 ${SMALL}`} onClick={() => setAsking("out")}>Sign out everywhere</button>}
    {u.history.length > 0 && <><h3 className="mt-7 font-medium">What admins did</h3><ul className="mt-2 text-sm">{u.history.map((h) => <li key={h.at} className="border-t border-line py-2.5"><span className="first-letter:uppercase inline-block">{h.action}</span>{h.detail && ` ${h.detail}`}<span className="block text-dim">{h.admin}, {ago(u.now - h.at)}</span></li>)}</ul></>}
    {!u.admin && <div className="mt-7 border-t border-line pt-5">{u.blocked ? <button className="btn-main" onClick={() => post(`users/${id}/block`, { blocked: false }).then(() => say(`${u.name} can sign in again`), (e) => toast.error(e.message))}>Unblock</button>
      : <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm"><span className="mb-1.5 block font-medium">Block for</span><Select label="Block for" value={hours} onChange={setHours} options={[["1", "An hour"], ["24", "A day"], ["168", "A week"], ["720", "30 days"], ["0", "Until I unblock"]]} /></label>
        <label className="min-w-40 flex-1 text-sm"><span className="mb-1.5 block font-medium">Reason <span className="font-normal text-dim">only admins see it</span></span><input className="field !h-10 !rounded-full" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button className={`${SMALL} text-bad`} onClick={() => setAsking("block")}>Block</button></div>}
      <button className="mt-3 block h-10 text-sm text-dim hover:text-bad" onClick={() => setAsking("delete")}>Delete this account</button></div>}
    <Confirm open={Boolean(asking)} onOpenChange={(o) => !o && setAsking(null)} title={{ out: `Sign out ${u.name}?`, block: `Block ${u.name}?`, delete: `Delete ${u.name}’s account?` }[asking] ?? ""} action={{ out: "Sign out", block: "Block", delete: "Delete account" }[asking] ?? "OK"}
      onConfirm={async () => {
        if (asking === "out") { await post(`users/${id}/signout`); say(`${u.name} is signed out`); }
        if (asking === "block") { await post(`users/${id}/block`, { blocked: true, hours: Number(hours) || null, reason }); setReason(""); say(`${u.name} is blocked`); }
        if (asking === "delete") { await post(`users/${id}/delete`); toast.success("Account deleted"); onClose(); }
      }}>{{ out: "Every device is signed out, and they can sign in again straight away. Rooms they’re in now stay open. If this is you, the device you’re using stays signed in.", block: `${u.email} is signed out and removed from every room, and any room they opened closes.`, delete: "Their name, email and devices are removed and any room they opened closes. They can sign up again, so block them instead to keep them away." }[asking]}</Confirm>
  </Sheet>;
}
