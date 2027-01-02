"use client";
import NumberFlow from "@number-flow/react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { formatTime } from "@/lib/media";
import { useAccount } from "@/lib/account";
import { Cover } from "./JamPlayer";
import { YouTubeBrowser } from "./JamYouTube";
import { ErrorText, Icon } from "./base";

export function Queue({ session, state, mayRun, connected, onPick }) {
  const { jam, covers, adding } = state, me = session.seat.id;
  const { youtube } = useAccount(), allowed = state.can.youtube, [browsing, setBrowsing] = useState(false);
  if (browsing && allowed) return <YouTubeBrowser session={session} clientId={youtube} onClose={() => setBrowsing(false)} />;
  return <>
    <AddLink session={session} connected={connected} onPick={onPick} allowed={allowed} onBrowse={youtube && allowed && (() => setBrowsing(true))} />
    {adding > 0 && <p role="status" className="px-4 pb-2 text-sm text-dim">Reading {adding} {adding === 1 ? "song" : "songs"}…</p>}
    <motion.ol layoutScroll className="flex-1 min-h-0 overflow-y-auto px-2 pb-4">
      {!jam.queue.length && <li className="px-2 py-6 text-dim text-pretty">Nothing is waiting. Anyone here can add songs, and the one with the most votes plays next.</li>}
      <AnimatePresence initial={false}>{jam.queue.map((song) => {
        const voted = song.votes.includes(me), removable = mayRun || song.by === me;
        return (
          <motion.li key={song.id} layout="position" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className="group flex items-center gap-3 rounded-[18px] px-2 py-2 hover:bg-white/8 focus-within:bg-white/8">
            {mayRun && song.ready ? <button className="relative shrink-0 rounded-[14px]" aria-label={`Play ${song.title} now`} title="Play now" onClick={() => session.act({ do: "pick", id: song.id })}>
              <Cover url={covers[song.id]} title={song.title} className="size-12 text-xl" />
              <span className="absolute inset-0 grid place-items-center rounded-[14px] bg-black/60 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"><Icon name="play" size={22} /></span></button>
              : <Cover url={covers[song.id]} title={song.title} className="size-12 text-xl" />}
            <div className="flex-1 min-w-0">
              <p className="truncate font-medium" title={song.title}>{song.title}</p>
              <p className="truncate text-sm text-dim">{!song.ready ? `On its way from ${song.byName}` : [song.artist, song.byName].filter(Boolean).join(", ")}{song.ready && song.seconds ? ` ${formatTime(song.seconds)}` : ""}</p>
            </div>
            {removable && <button className={QUIET} aria-label={`Remove ${song.title}`} title="Remove" onClick={() => session.act({ do: "remove", id: song.id })}><Icon name="close" size={16} /></button>}
            <button aria-pressed={voted} aria-label={`Vote for ${song.title}, ${song.votes.length} ${song.votes.length === 1 ? "vote" : "votes"}`} disabled={!connected} onClick={() => session.act({ do: "vote", id: song.id })}
              className={`shrink-0 grid place-items-center min-w-11 h-12 rounded-[16px] transition duration-200 active:scale-90 ${voted ? "bg-ink text-bg" : "bg-white/8 hover:bg-white/16"}`}>
              <Icon name="up" size={16} /><span className="text-xs font-semibold tabular-nums -mt-1"><NumberFlow value={song.votes.length} /></span></button>
          </motion.li>);
      })}</AnimatePresence>
    </motion.ol>
  </>;
}
const QUIET = "size-10 -mx-1 shrink-0 hidden place-items-center rounded-full text-dim hover:text-ink group-hover:grid group-focus-within:grid pointer-coarse:grid";

function AddLink({ session, connected, onPick, onBrowse, allowed }) {
  const [link, setLink] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    if (!link.trim()) return;
    setBusy(true); setError("");
    try { await session.music.addLink(link); setLink(""); } catch (err) { setError(err.message); }
    setBusy(false);
  }
  return (
    <div className="shrink-0 px-4 pb-3 space-y-2">
      <button className="btn-main w-full" disabled={!connected} onClick={onPick}><Icon name="plus" size={18} />Add songs from this device</button>
      {onBrowse && <button className="btn-quiet w-full" disabled={!connected} onClick={onBrowse}>Browse your YouTube</button>}
      {allowed && <form onSubmit={submit} className="flex gap-1.5">
        <input className="field !rounded-full !text-sm" aria-label="YouTube link" placeholder="Or paste a YouTube link" value={link} onChange={(e) => { setLink(e.target.value); setError(""); }} autoComplete="off" inputMode="url" />
        <button className="btn-quiet !px-3.5 text-sm" disabled={busy || !connected || !link.trim()}>{busy ? "…" : "Add"}</button>
      </form>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
