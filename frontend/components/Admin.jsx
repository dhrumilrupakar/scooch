"use client";
import NumberFlow from "@number-flow/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ago } from "@/lib/utils";
import { Analytics } from "./Analytics";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsHighlight, TabsHighlightItem, TabsList, TabsTrigger } from "./animate-ui/tabs";
import { Confirm, ErrorText, Initial, Logo, Spinner, Toggle } from "./base";
import { Light } from "./Light";
import { Notices } from "./Providers";

const post = (path, body) => api(`/admin/${path}`, { method: "POST", body: body ?? {} });
export const APPS = { movie: "Scooch", music: "OpenGarage" };

export default function Admin() {
  const [tab, setTab] = useState("now");
  useEffect(() => { document.title = "Admin"; }, []);
  return (
    <div data-app="movies" className="relative min-h-dvh overflow-clip">
      <Light split glow={0.55} className="!fixed [mask-image:linear-gradient(#000,transparent_85%)]" />
      <Tabs value={tab} onValueChange={setTab} className="relative mx-auto max-w-[78rem] px-4 sm:px-8 pb-24">
        <header className="sticky top-3 z-20 mt-3 glass-deep rounded-[20px] sm:rounded-full pl-6 pr-2 py-2 max-sm:px-3 max-sm:pt-4 max-sm:pb-3 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Logo /><span className="text-dim -ml-3">Admin</span>
          <TabsHighlight className="absolute inset-0 rounded-full bg-white/18"><TabsList className="flex max-sm:w-full sm:ml-auto rounded-full bg-black/30 p-1">
            {[["now", "Right now"], ["numbers", "Analytics"], ["people", "People"], ["site", "Site"]].map(([id, label]) => (
              <TabsHighlightItem key={id} value={id} className="flex-1"><TabsTrigger value={id} className="relative z-10 w-full h-10 px-3 sm:px-5 rounded-full text-sm font-medium whitespace-nowrap text-dim transition-colors data-[state=active]:text-ink">{label}</TabsTrigger></TabsHighlightItem>))}
          </TabsList></TabsHighlight>
        </header>
        {[["now", Now], ["numbers", Analytics], ["people", People], ["site", Site]].map(([id, Page]) => <TabsContent key={id} value={id} transition={{ duration: 0.15 }} className="pt-8">{tab === id && <Page />}</TabsContent>)}
      </Tabs>
      <Notices />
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
  const { data, error, load } = useLoad("overview", 15_000), [closing, setClosing] = useState(null);
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const live = data.rooms.filter((r) => r.live), people = live.reduce((n, r) => n + r.people, 0);
  return <>
    <dl className="grid grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr] gap-3">
      <Figure label="People in rooms" n={people} big live={people > 0} />
      {["movie", "music"].map((kind) => <Figure key={kind} label={`${APPS[kind]} rooms`} n={live.filter((r) => r.kind === kind).length} />)}
      <Figure label="Accounts" n={data.users} />
    </dl>
    <section className="glass mt-3 rounded-[20px] p-5 sm:p-7">
    <h1 className="text-2xl font-normal">Open rooms</h1>
    <p className="mt-1 text-dim">You can see that rooms exist, not what happens inside them.</p>
    <div className="mt-3"><ErrorText>{error}</ErrorText></div>
    <ul className="mt-4">{data.rooms.map((r) => (
      <li key={r.code} className={`grid grid-cols-[1fr_auto] sm:grid-cols-[1.4fr_1fr_6rem_7rem_auto] items-center gap-x-5 border-t border-line py-3.5 ${r.live ? "" : "text-dim"}`}>
        <div className="min-w-0"><p className="truncate font-medium">{r.name}</p><p className="text-sm text-dim">{APPS[r.kind]}<span className="sm:hidden">, {r.live ? `${r.people} inside` : "empty"}</span></p></div>
        <div className="min-w-0 max-sm:hidden"><p className="truncate">{r.host}</p><p className="truncate text-sm text-dim">{r.email}</p></div>
        <p className="tabular-nums max-sm:hidden">{r.live ? <>{r.people} inside</> : "Empty"}</p><p className="text-sm text-dim max-sm:hidden">{ago(data.now - r.created_at)}</p>
        <button className="btn-quiet !h-10 !px-3.5 text-sm" aria-label={`Close ${r.name}`} onClick={() => setClosing(r)}>Close</button>
      </li>))}</ul>
    <Confirm open={Boolean(closing)} onOpenChange={(o) => !o && setClosing(null)} title={`Close “${closing?.name}”?`} action="Close room" onConfirm={async () => { await post(`rooms/${closing.code}/close`); toast.success("Room closed"); load(); }}>Everyone inside is sent out, and the link stops working.</Confirm>
    {!data.rooms.length && <p className="border-t border-line py-8 text-dim">No rooms are open. They show up here as soon as someone starts one.</p>}
    </section>
  </>;
}

// One number on its own pane. The largest one glows while somebody is in a room.
export const Figure = ({ label, n, big, live }) => (
  <div className={`glass relative flex flex-col-reverse justify-between gap-6 overflow-hidden rounded-[20px] p-5 sm:p-6 ${big ? "max-lg:col-span-2" : ""}`}>
    <dd style={{ fontVariantNumeric: "normal" }} className={`display ${big ? "text-6xl sm:text-7xl" : "text-4xl sm:text-5xl"}`}><NumberFlow value={n} /></dd>
    <dt className="flex items-center gap-2.5 text-sm text-dim">{label}{live && <span className="flex items-center gap-1.5 text-ink"><span className="size-2 rounded-full bg-good" />Live</span>}</dt>
  </div>);

function People() {
  const [search, setSearch] = useState("");
  const { data, error, load } = useLoad(`users?search=${encodeURIComponent(search)}`), [blocking, setBlocking] = useState(null), [ending, setEnding] = useState(null);
  const set = async (u, blocked) => { await post(`users/${u.id}/block`, { blocked }); toast.success(blocked ? `${u.name} is blocked` : `${u.name} can sign in again`); load(); };
  return <section className="glass rounded-[20px] p-5 sm:p-7">
    <input className="field !rounded-full max-w-sm" type="search" aria-label="Find someone" placeholder="Find by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
    <div className="mt-3"><ErrorText>{error}</ErrorText></div>
    <ul className="mt-4">{data?.users.map((u) => (
      <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 border-t border-line">
        <Initial name={u.name} className="size-10" />
        <div className="flex-1 min-w-40"><p className="truncate font-medium">{u.name}{u.blocked && <span className="ml-2 text-sm text-bad">Blocked</span>}</p><p className="truncate text-sm text-dim">{u.email}</p></div>
        <p className="hidden sm:block text-right text-sm text-dim">{u.devices ? `On ${u.devices} ${u.devices === 1 ? "device" : "devices"}` : "Signed out"}<span className="block">Last signed in {ago(Date.now() / 1000 - u.last_login)}</span></p>
        {u.devices > 0 && <button className="btn-quiet !h-10 !px-3.5 text-sm" aria-label={`Sign out ${u.name}`} onClick={() => setEnding(u)}>Sign out</button>}
        <button className="btn-quiet !h-10 !px-3.5 text-sm" onClick={() => (u.blocked ? set(u, false).catch((e) => toast.error(e.message)) : setBlocking(u))}>{u.blocked ? "Unblock" : "Block"}</button>
      </li>))}</ul>
    {data && !data.users.length && <p className="py-6 text-dim">{search ? "Nobody matches that." : "No accounts yet. People appear here once they sign in."}</p>}
    <Confirm open={Boolean(ending)} onOpenChange={(o) => !o && setEnding(null)} title={`Sign out ${ending?.name}?`} action="Sign out" onConfirm={async () => { await post(`users/${ending.id}/signout`); toast.success(`${ending.name} is signed out`); load(); }}>{ending?.email} is signed out on every device and can sign in again straight away. Rooms they’re in now stay open. If this is you, the device you’re using stays signed in.</Confirm>
    <Confirm open={Boolean(blocking)} onOpenChange={(o) => !o && setBlocking(null)} title={`Block ${blocking?.name}?`} action="Block" onConfirm={() => set(blocking, true)}>{blocking?.email} is signed out, removed from every room, and can’t come back until you unblock them.</Confirm>
  </section>;
}

function Site() {
  const { data, error } = useLoad("overview");
  const [form, setForm] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setForm(data.site); }, [data]);
  if (!form) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const change = (patch) => { setForm({ ...form, ...patch }); };
  const save = async (e) => { e.preventDefault(); setBusy(true); try { setForm(await post("site", form)); toast.success("Saved", { description: "Visitors see it from their next page." }); } catch (err) { toast.error(err.message); } setBusy(false); };
  return (
    <form onSubmit={save} className="glass max-w-xl rounded-[20px] p-5 sm:p-8 space-y-6">
      <Toggle label="Scooch" note="People can open new movie rooms" checked={form.movie} onChange={(movie) => change({ movie })} />
      <Toggle label="OpenGarage" note="People can open new music rooms" checked={form.music} onChange={(music) => change({ music })} />
      <p className="text-sm text-dim">Switching an app off leaves rooms that are already open alone.</p>
      <label className="block"><span className="block mb-1.5 text-sm font-medium">Notice for everyone</span>
        <input className="field" maxLength={200} placeholder="Down for an hour tonight at 9" value={form.notice} onChange={(e) => change({ notice: e.target.value })} />
        <span className="block mt-1.5 text-sm text-dim">Shown at the top of the start pages. Leave empty for none.</span></label>
      <button className="btn-main" disabled={busy}>Save changes</button>
    </form>
  );
}
