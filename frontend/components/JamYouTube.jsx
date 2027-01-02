"use client";
import { useEffect, useRef, useState } from "react";
import { connect, connected, disconnect, liked, loadGoogle, playlists, search, videosIn } from "@/lib/music/youtube";
import { ErrorText, Icon, Spinner } from "./base";

const LIKED = { id: "liked", title: "Liked videos" };

export function YouTubeBrowser({ session, clientId, onClose }) {
  const [on, setOn] = useState(connected()), [error, setError] = useState(""), [words, setWords] = useState("");
  const [place, setPlace] = useState(null);      // null = the list of playlists
  const [list, setList] = useState(null), [added, setAdded] = useState({});
  const latest = useRef(0);
  useEffect(() => { loadGoogle().catch((e) => setError(e.message)); }, []);

  async function show(next, load, more) {
    const turn = ++latest.current;
    setPlace(next); setError(""); if (!more) setList(null);
    try {
      const found = await load();
      if (turn === latest.current) setList((old) => ({ next: found.next, items: more ? [...old.items, ...found.items] : found.items }));
    } catch (e) { if (turn === latest.current) { setError(e.message); setList((old) => old ?? { items: [] }); if (e.expired) setOn(false); } }
  }
  const home = (page) => show(null, () => playlists(page), page);
  const open = (p, page) => show(p, () => (p.id === "liked" ? liked(page) : videosIn(p.id, page)), page);
  useEffect(() => { if (on) home(); }, [on]); // eslint-disable-line

  async function join() {
    setError("");
    try { await connect(clientId); session.music.tube.personal = true; setOn(true); } catch (e) { setError(e.message); }
  }
  async function add(item) {
    setAdded((a) => ({ ...a, [item.video]: "busy" })); setError("");
    try { await session.music.addVideos([item]); setAdded((a) => ({ ...a, [item.video]: "done" })); }
    catch (e) { setError(e.message); setAdded((a) => ({ ...a, [item.video]: null })); }
  }

  async function addAll() {
    const some = list.items.filter((v) => !added[v.video]); setError("");
    setAdded((a) => ({ ...a, ...Object.fromEntries(some.map((v) => [v.video, "busy"])) }));
    try { await session.music.addVideos(some); setAdded((a) => ({ ...a, ...Object.fromEntries(some.map((v) => [v.video, "done"])) })); } catch (e) { setError(e.message); setAdded({}); }
  }

  return (
    <section aria-label="Your YouTube" className="flex-1 min-h-0 flex flex-col">
      <div className="shrink-0 flex items-center gap-1 pl-2 pr-4">
        <button className="icon-btn" aria-label={place ? "Back to playlists" : "Back to the queue"} onClick={() => (place ? home() : onClose())}><Icon name="back" size={18} /></button>
        <h2 className="flex-1 min-w-0 truncate font-semibold">{place?.title ?? "Your YouTube"}</h2>
        {on && place && list?.items.length > 1 && <button className="btn-quiet !h-9 !px-3.5 mr-2 text-sm" disabled={list.items.every((v) => added[v.video])} onClick={addAll}>Add all</button>}
        {on && <button className="text-sm text-dim hover:text-ink" onClick={() => { disconnect(); session.music.tube.personal = false; setOn(false); setList(null); setPlace(null); }}>Disconnect</button>}
      </div>
      {!on ? (
        <div className="p-4 space-y-4">
          <p className="text-dim text-pretty">Sign in on Google’s own page to add songs from your playlists and liked videos. We can look at them, never change them, and the connection ends when you close this tab.</p>
          <ErrorText>{error}</ErrorText>
          <button className="btn-main w-full" onClick={join}>Connect YouTube</button>
          <p className="text-sm text-dim">By connecting you agree to the <a className="underline underline-offset-2" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a>. See our <a className="underline underline-offset-2" href="/privacy" target="_blank">privacy page</a>.</p>
        </div>
      ) : <>
        <form className="shrink-0 flex gap-1.5 p-3" onSubmit={(e) => { e.preventDefault(); if (words.trim()) show({ id: "search", title: `“${words.trim()}”` }, () => search(words.trim())); }}>
          <input className="field !rounded-full !text-sm" type="search" aria-label="Search YouTube" placeholder="Search YouTube" value={words} onChange={(e) => setWords(e.target.value)} />
          <button className="btn-quiet !px-3.5 text-sm" disabled={!words.trim()}>Search</button>
        </form>
        <div className="px-4 empty:hidden"><ErrorText>{error}</ErrorText></div>
        <ul className="flex-1 min-h-0 overflow-y-auto px-2 pb-4">
          {!list && <li className="p-3"><Spinner /></li>}
          {list && !place && [LIKED, ...list.items].map((p) => (
            <li key={p.id}><button className="w-full flex items-center gap-3 rounded-[16px] px-2 py-1.5 text-left hover:bg-white/8" onClick={() => open(p)}>
              <Thumb url={p.image} /><span className="min-w-0"><span className="block truncate font-medium">{p.title}</span>{p.count != null && <span className="block text-sm text-dim">{p.count} {p.count === 1 ? "video" : "videos"}</span>}</span></button></li>))}
          {list && place && list.items.map((v, i) => (
            <li key={`${v.video}-${i}`} className="flex items-center gap-3 rounded-[16px] px-2 py-1.5 hover:bg-white/8">
              <Thumb url={v.image} />
              <div className="flex-1 min-w-0"><p className="truncate font-medium" title={v.title}>{v.title}</p><p className="truncate text-sm text-dim">{v.artist}</p></div>
              <button className="icon-btn !bg-white/8 hover:!bg-white/16" aria-label={`Add ${v.title}`} disabled={Boolean(added[v.video])} onClick={() => add(v)}><Icon name={added[v.video] === "done" ? "check" : "plus"} size={18} /></button>
            </li>))}
          {list && place && !list.items.length && !error && <li className="px-2 py-6 text-dim">Nothing here that can be played.</li>}
          {list?.next && <li className="p-2"><button className="btn-quiet w-full !h-10 text-sm" onClick={() => (place ? open(place, list.next) : home(list.next))}>Show more</button></li>}
        </ul>
      </>}
    </section>
  );
}
// eslint-disable-next-line @next/next/no-img-element
const Thumb = ({ url }) => url ? <img src={url} alt="" className="shrink-0 w-16 aspect-video object-cover rounded-[8px] bg-white/8" /> : <span className="shrink-0 w-16 aspect-video grid place-items-center rounded-[8px] bg-white/8 text-dim"><Icon name="play" size={16} /></span>;
