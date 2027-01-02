"use client";
import { useState } from "react";
import { formatTime } from "@/lib/media";
import { useAccount } from "@/lib/account";
import { Cover } from "./JamPlayer";
import { YouTubeBrowser } from "./JamYouTube";
import { ErrorText, Icon } from "./ui";

export function Queue({ session, state, isHost, mayRun, connected, onPick }) {
  const { jam, covers, adding } = state, me = session.seat.id;
  const { youtube } = useAccount(), [browsing, setBrowsing] = useState(false);
  if (browsing) return <YouTubeBrowser session={session} clientId={youtube} onClose={() => setBrowsing(false)} />;
  return <>
    <AddLink session={session} connected={connected} onPick={onPick} onBrowse={youtube && (() => setBrowsing(true))} />
    {adding > 0 && <p role="status" className="px-4 pb-2 text-sm text-dim">Reading {adding} {adding === 1 ? "song" : "songs"}…</p>}
    <ol className="flex-1 min-h-0 overflow-y-auto px-2 pb-4">
      {!jam.queue.length && <li className="px-2 py-6 text-dim text-pretty">Nothing is waiting. Anyone here can add songs, and the one with the most votes plays next.</li>}
      {jam.queue.map((song) => {
        const voted = song.votes.includes(me), removable = mayRun || song.by === me;
        return (
          <li key={song.id} className="group flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-white/8 focus-within:bg-white/8">
            <Cover url={covers[song.id]} title={song.title} className="size-11 text-xl" />
            <div className="flex-1 min-w-0">
              <p className="truncate font-medium" title={song.title}>{song.title}</p>
              <p className="truncate text-sm text-dim">{!song.ready ? `On its way from ${song.byName}` : [song.artist, song.byName].filter(Boolean).join(", ")}{song.ready && song.seconds ? ` ${formatTime(song.seconds)}` : ""}</p>
            </div>
            {mayRun && song.ready && <button className={QUIET} aria-label={`Play ${song.title} now`} title="Play now" onClick={() => session.act({ do: "pick", id: song.id })}><Icon name="play" size={16} /></button>}
            {removable && <button className={QUIET} aria-label={`Remove ${song.title}`} title="Remove" onClick={() => session.act({ do: "remove", id: song.id })}><Icon name="close" size={16} /></button>}
            <button aria-pressed={voted} aria-label={`Vote for ${song.title}, ${song.votes.length} ${song.votes.length === 1 ? "vote" : "votes"}`} disabled={!connected} onClick={() => session.act({ do: "vote", id: song.id })}
              className={`shrink-0 grid place-items-center min-w-10 h-11 rounded-md transition duration-200 active:scale-90 ${voted ? "bg-white text-black" : "bg-white/8 hover:bg-white/16"}`}>
              <Icon name="up" size={16} /><span className="text-xs font-semibold tabular-nums -mt-1">{song.votes.length}</span></button>
          </li>);
      })}
    </ol>
  </>;
}
const QUIET = "size-8 shrink-0 grid place-items-center rounded text-dim hover:text-ink opacity-0 group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100 transition-opacity";

function AddLink({ session, connected, onPick, onBrowse }) {
  const [link, setLink] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    if (!link.trim()) return;
    setBusy(true); setError("");
    try { await session.music.addLink(link); setLink(""); } catch (err) { setError(err.message); }
    setBusy(false);
  }
  return (
    <div className="shrink-0 p-3 space-y-2">
      <button className="btn-main w-full" disabled={!connected} onClick={onPick}><Icon name="plus" size={18} />Add songs from this device</button>
      {onBrowse && <button className="btn-quiet w-full" disabled={!connected} onClick={onBrowse}>Browse your YouTube</button>}
      <form onSubmit={submit} className="flex gap-1.5">
        <input className="field !text-sm" aria-label="YouTube link" placeholder="Or paste a YouTube link" value={link} onChange={(e) => { setLink(e.target.value); setError(""); }} autoComplete="off" inputMode="url" />
        <button className="btn-quiet !px-3.5 text-sm" disabled={busy || !connected || !link.trim()}>{busy ? "…" : "Add"}</button>
      </form>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
