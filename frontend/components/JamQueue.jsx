"use client";
import NumberFlow from "@number-flow/react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { formatTime } from "@/lib/media";
import { useAccount } from "@/lib/account";
import { findLinks } from "@/lib/music/links";
import { Cover } from "./JamPlayer";
import { Playlists, SavePlaylist } from "./JamPlaylists";
import { YouTubeBrowser } from "./JamYouTube";
import { ErrorText, Icon } from "./base";

export function Queue({ session, state, mayRun, connected, onPick }) {
  const { jam, covers, adding } = state, me = session.seat.id;
  const { youtube } = useAccount(), allowed = state.can.youtube, [view, setView] = useState("queue");
  const [picked, setPicked] = useState(null), [saving, setSaving] = useState(false); // picked: null, or the songs ticked while selecting
  const chosen = picked ? jam.queue.filter((s) => picked.has(s.id)) : [], own = (s) => mayRun || s.by === me;
  const stop = () => { setPicked(null); setSaving(false); };
  const flip = (id) => setPicked((p) => { const next = new Set(p); next.has(id) ? next.delete(id) : next.add(id); return next; });
  if (view === "playlists") return <Playlists session={session} state={state} connected={connected} onClose={() => setView("queue")} />;
  if (view === "youtube" && allowed) return <YouTubeBrowser session={session} clientId={youtube} onClose={() => setView("queue")} />;
  return <>
    <AddLink session={session} connected={connected} onPick={onPick} allowed={allowed} onPlaylists={() => setView("playlists")} onBrowse={youtube && allowed && (() => setView("youtube"))} />
    {adding > 0 && <p role="status" className="px-4 pb-2 text-sm text-dim">Reading {adding} {adding === 1 ? "song" : "songs"}…</p>}
    {jam.queue.length > 0 && <div className="shrink-0 flex items-center gap-1 pl-5 pr-3 pb-1 text-sm">
      <p className="flex-1 text-dim">{picked ? `${chosen.length} selected` : `${jam.queue.length} ${jam.queue.length === 1 ? "song" : "songs"}${jam.shuffle ? ", shuffled" : ""}`}</p>
      {picked && <button className="h-9 px-2 text-dim hover:text-ink" onClick={() => setPicked(new Set(chosen.length === jam.queue.length ? [] : jam.queue.map((s) => s.id)))}>{chosen.length === jam.queue.length ? "None" : "All"}</button>}
      <button className="h-9 px-2 text-dim hover:text-ink" onClick={() => (picked ? stop() : setPicked(new Set()))}>{picked ? "Done" : "Select"}</button></div>}
    {saving && chosen.length > 0 && <SavePlaylist session={session} chosen={chosen} onDone={stop} />}
    <motion.ol layoutScroll className="flex-1 min-h-0 overflow-y-auto px-2 pb-4">
      {!jam.queue.length && <li className="px-2 py-6 text-dim text-pretty">Nothing is waiting. Anyone here can add songs, and the one with the most votes plays next.</li>}
      <AnimatePresence initial={false}>{jam.queue.map((song) => {
        const voted = song.votes.includes(me), ticked = picked?.has(song.id);
        return (
          <motion.li key={song.id} layout="position" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className="group flex items-center gap-3 rounded-[18px] px-2 py-2 hover:bg-white/8 focus-within:bg-white/8">
            {picked && <button role="checkbox" aria-checked={ticked} aria-label={`Select ${song.title}`} onClick={() => flip(song.id)} className={`-mr-1 grid size-10 shrink-0 place-items-center`}><span className={`grid size-5 place-items-center rounded-[6px] ${ticked ? "bg-ink text-bg" : "shadow-[inset_0_0_0_1.5px_#ffffff66]"}`}>{ticked && <Icon name="check" size={14} />}</span></button>}
            {mayRun && song.ready && !picked ? <button className="relative shrink-0 rounded-[14px]" aria-label={`Play ${song.title} now`} title="Play now" onClick={() => session.act({ do: "pick", id: song.id })}>
              <Cover url={covers[song.id]} title={song.title} className="size-12 text-xl" />
              <span className="absolute inset-0 grid place-items-center rounded-[14px] bg-black/60 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"><Icon name="play" size={22} /></span></button>
              : <Cover url={covers[song.id]} title={song.title} className="size-12 text-xl" />}
            <div className="flex-1 min-w-0">
              <p className="truncate font-medium" title={song.title}>{song.title}</p>
              <p className="truncate text-sm text-dim">{!song.ready ? `On its way from ${song.byName}` : [song.artist, song.byName].filter(Boolean).join(", ")}{song.ready && song.seconds ? ` ${formatTime(song.seconds)}` : ""}</p>
            </div>
            {song.pin && !picked && <span className="shrink-0 text-sm text-dim">Next</span>}
            {own(song) && !picked && <button className={QUIET} aria-label={`Remove ${song.title}`} title="Remove" onClick={() => session.act({ do: "remove", id: song.id })}><Icon name="close" size={16} /></button>}
            {!picked && <button aria-pressed={voted} aria-label={`Vote for ${song.title}, ${song.votes.length} ${song.votes.length === 1 ? "vote" : "votes"}`} disabled={!connected} onClick={() => session.act({ do: "vote", id: song.id })}
              className={`shrink-0 grid place-items-center min-w-11 h-12 rounded-[16px] transition duration-200 active:scale-90 ${voted ? "bg-ink text-bg" : "bg-white/8 hover:bg-white/16"}`}>
              <Icon name="up" size={16} /><span className="text-xs font-semibold tabular-nums -mt-1"><NumberFlow value={song.votes.length} /></span></button>}
          </motion.li>);
      })}</AnimatePresence>
    </motion.ol>
    {picked && !saving && <div className="shrink-0 flex flex-wrap gap-2 border-t border-line p-3">
      {mayRun && <button className={TOOL} disabled={!chosen.length} onClick={() => { session.act({ do: "first", ids: chosen.map((s) => s.id) }); stop(); }}>Play next</button>}
      <button className={TOOL} disabled={!chosen.length} onClick={() => setSaving(true)}>Save as playlist</button>
      <button className={TOOL} disabled={!chosen.some(own)} title={mayRun ? undefined : "You can remove the songs you added"} onClick={() => { session.act({ do: "remove", ids: chosen.filter(own).map((s) => s.id) }); stop(); }}>Remove</button></div>}
  </>;
}
const TOOL = "btn-quiet !h-10 !px-4 text-sm flex-1";
const QUIET = "size-10 -mx-1 shrink-0 hidden place-items-center rounded-full text-dim hover:text-ink group-hover:grid group-focus-within:grid pointer-coarse:grid";

function AddLink({ session, connected, onPick, onBrowse, onPlaylists, allowed }) {
  const [link, setLink] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), box = useRef(null);
  async function add(text) {
    if (!text.trim() || busy) return;
    setBusy(true); setError("");
    try { const { left } = await session.music.addLinks(text, box.current); setLink(""); if (left) setError(`${left} of them couldn’t be added. Their owners may not allow other websites, or the queue is full.`); }
    catch (err) { setError(err.message); }
    setBusy(false);
  }
  // A text box of one line would run several links together, so those are added straight from the clipboard.
  function paste(e) {
    const text = e.clipboardData.getData("text"), { videos, lists } = findLinks(text);
    if (connected && videos.length + lists.length > 1) { e.preventDefault(); add(text); }
  }
  return (
    <div className="shrink-0 px-4 pb-3 space-y-2">
      <button className="btn-main w-full" disabled={!connected} title="You can choose several at once" onClick={onPick}><Icon name="plus" size={18} />Add songs from this device</button>
      <div className="flex gap-2"><button className="btn-quiet flex-1 !px-3" onClick={onPlaylists}><Icon name="list" size={18} />Playlists</button>
        {onBrowse && <button className="btn-quiet flex-1 !px-3" disabled={!connected} onClick={onBrowse}>Browse your YouTube</button>}</div>
      {allowed && <form onSubmit={(e) => { e.preventDefault(); add(link); }} className="flex gap-1.5">
        <input className="field !rounded-full !text-sm" aria-label="YouTube link" placeholder="YouTube or YouTube Music links" value={link} onPaste={paste} onChange={(e) => { setLink(e.target.value); setError(""); }} autoComplete="off" inputMode="url" />
        <button className="btn-quiet !px-3.5 text-sm" disabled={busy || !connected || !link.trim()}>{busy ? "…" : "Add"}</button>
      </form>}
      {/* YouTube's player shows here for a moment while it reads a playlist. */}
      <div ref={box} className="h-[200px] overflow-hidden rounded-[14px] empty:hidden" />
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
