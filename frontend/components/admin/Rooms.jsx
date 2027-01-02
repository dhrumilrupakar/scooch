"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ago } from "@/lib/utils";
import { Confirm, ErrorText, Initial, Spinner } from "../base";
import { APPS, Pane, Pick, SMALL, Sheet, Write, post, useLoad } from "./parts";

export function Rooms() {
  const { data, error, load } = useLoad("overview", 10_000);
  const [show, setShow] = useState("all"), [search, setSearch] = useState(""), [open, setOpen] = useState(null), [asking, setAsking] = useState(null), [writing, setWriting] = useState(false);
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const find = search.trim().toLowerCase(), empty = data.rooms.filter((r) => !r.live).length;
  const rooms = data.rooms.filter((r) => (show === "all" || (show === "live" ? r.live : show === "empty" ? !r.live : r.kind === show)) && (!find || [r.name, r.host, r.email, r.code].some((v) => v?.toLowerCase().includes(find))));
  const many = async (which) => { const { rooms: n } = await post("close", { which }); toast.success(`${n} ${n === 1 ? "room" : "rooms"} closed`); load(); };
  return <>
    <div className="flex flex-wrap items-center gap-3">
      <Pick label="Which rooms" value={show} options={[["all", `All ${data.rooms.length}`], ["live", "In use"], ["empty", "Empty"], ["movie", "Scooch"], ["music", "OpenGarage"]]} onPick={setShow} />
      <input type="search" className="field !w-56 !h-10 !rounded-full !text-sm" aria-label="Find a room" placeholder="Name, host or code" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="sm:ml-auto flex flex-wrap gap-2">
        <button className={SMALL} disabled={!data.rooms.length} onClick={() => setWriting(true)}>Message all</button>
        <button className={SMALL} disabled={!empty} onClick={() => setAsking("empty")}>Close empty</button>
        <button className={`${SMALL} text-bad`} disabled={!data.rooms.length} onClick={() => setAsking("all")}>Close all</button></div>
    </div>
    <Pane className="mt-4" title="Open rooms" note="You can see that rooms exist and who is in them, not what happens inside."><ErrorText>{error}</ErrorText>
      <ul className="mt-4">{rooms.map((r) => (
        <li key={r.code} className={`grid grid-cols-[1fr_auto] sm:grid-cols-[1.4fr_1.2fr_6rem_7rem_auto] items-center gap-x-5 border-t border-line py-3 ${r.live ? "" : "text-dim"}`}>
          <div className="min-w-0"><p className="truncate font-medium">{r.name}</p><p className="truncate text-sm text-dim">{[APPS[r.kind], r.locked && "locked", r.private && "has a password", r.live && !r.host_here && "host away"].filter(Boolean).join(", ")}<span className="sm:hidden">, {r.people} inside</span></p></div>
          <div className="min-w-0 max-sm:hidden"><p className="truncate">{r.host}</p><p className="truncate text-sm text-dim">{r.email}</p></div>
          <p className="tabular-nums max-sm:hidden">{r.live ? `${r.people} inside` : "Empty"}</p><p className="text-sm text-dim max-sm:hidden">{ago(data.now - r.created_at)}</p>
          <button className={SMALL} aria-label={`Manage ${r.name}`} onClick={() => setOpen(r.code)}>Manage</button>
        </li>))}</ul>
      {!rooms.length && <p className="border-t border-line py-8 text-dim">{data.rooms.length ? "No room matches that." : "No rooms are open. They show up here as soon as someone starts one."}</p>}
    </Pane>
    {open && <Room code={open} onClose={() => { setOpen(null); load(); }} />}
    <Write open={writing} onClose={() => setWriting(false)} title="Message every open room" note="It pops up for everyone inside, within about 20 seconds." send={async (text) => { await post("message", { text }); toast.success("Message sent"); }} />
    <Confirm open={Boolean(asking)} onOpenChange={(o) => !o && setAsking(null)} title={asking === "empty" ? `Close ${empty} empty ${empty === 1 ? "room" : "rooms"}?` : `Close all ${data.rooms.length} rooms?`} action={asking === "empty" ? "Close empty rooms" : "Close every room"} onConfirm={() => many(asking)}>{asking === "empty" ? "Nobody is inside them. Their links stop working." : "Everyone is sent out and every link stops working. This can’t be undone."}</Confirm>
  </>;
}

function Room({ code, onClose }) {
  const { data: r, error, load } = useLoad(`rooms/${code}`, 5000), [writing, setWriting] = useState(false), [asking, setAsking] = useState(null);
  useEffect(() => { if (error && !r) { toast(error); onClose(); } }, [error]); // eslint-disable-line
  if (!r) return null;
  const run = (work, done) => work.then(() => { toast.success(done); load(); }, (e) => toast.error(e.message));
  return <Sheet open onClose={onClose} title={r.name} note={`${APPS[r.kind]}, code ${r.code}, opened ${ago(r.now - r.created_at)}`}>
    <div className="mt-5 flex flex-wrap gap-2">
      <button className={SMALL} onClick={() => setWriting(true)}>Send a message</button>
      <button className={SMALL} onClick={() => run(post(`rooms/${code}/lock`, { locked: !r.locked }), r.locked ? "Room unlocked" : "Room locked")}>{r.locked ? "Unlock" : "Lock"}</button>
      <button className={`${SMALL} text-bad`} onClick={() => setAsking({ close: true })}>Close room</button>
    </div>
    <dl className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">{[["Seats for guests", r.max_viewers], ["Most at once", r.peak], ["Password", r.private ? "Yes" : "No"], ["Closes", new Date(r.expires_at * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })]].map(([k, v]) => <div key={k}><dt className="text-dim">{k}</dt><dd className="mt-0.5 text-base">{v}</dd></div>)}</dl>
    <h3 className="mt-7 font-medium">People</h3>
    <ul className="mt-2">{r.people.map((p) => <li key={p.id} className={`flex items-center gap-3 border-t border-line py-2.5 ${p.here ? "" : "opacity-60"}`}><Initial name={p.name} className="size-9" />
      <div className="min-w-0 flex-1"><p className="truncate">{p.name}</p><p className="truncate text-sm text-dim">{[p.role === "host" ? "Host" : "Guest", p.email, !p.here && `left ${ago(r.now - p.last_seen)}`].filter(Boolean).join(", ")}</p></div>
      {p.role !== "host" && <button className={SMALL} aria-label={`Remove ${p.name}`} onClick={() => setAsking(p)}>Remove</button>}</li>)}</ul>
    <Write open={writing} onClose={() => setWriting(false)} title={`Message “${r.name}”`} note="It pops up for everyone inside, within about 20 seconds." send={async (text) => { await post(`rooms/${code}/message`, { text }); toast.success("Message sent"); }} />
    <Confirm open={Boolean(asking)} onOpenChange={(o) => !o && setAsking(null)} title={asking?.close ? `Close “${r.name}”?` : `Remove ${asking?.name}?`} action={asking?.close ? "Close the room" : "Remove"}
      onConfirm={async () => { if (asking.close) { await post(`rooms/${code}/close`); toast.success("Room closed"); onClose(); } else { await post(`rooms/${code}/remove`, { id: asking.id }); toast.success(`${asking.name} was removed`); load(); } }}>{asking?.close ? "Everyone inside is sent out, and the link stops working." : "They can come back with the link unless you lock the room. To keep them off the site, block their account."}</Confirm>
  </Sheet>;
}
