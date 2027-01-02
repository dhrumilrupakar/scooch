"use client";
import { useEffect, useRef, useState } from "react";
import { formatTime } from "@/lib/media";
import { Icon } from "./ui";

export function NowPlaying({ session, state, mayRun, looking, onLook, onAdd }) {
  const { jam, sound, covers, volume } = state, { now } = jam, { music } = session;
  const loud = useRef(0.8);
  const status = !now ? null : now.waiting || sound.loading || sound.progress != null
    ? sound.progress ? `Fetching the song, ${Math.round(sound.progress * 100)}%` : "Getting the song ready…"
    : sound.failed ? "This browser can't play this song's format" : !now.playing ? "Paused" : null;
  return (
    <section aria-label="Now playing" className="relative z-30 shrink-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-4 sm:px-6 pb-3 pt-10">
      {now ? (
        <div className="flex items-end gap-4">
          <Cover url={covers[now.song.id]} title={now.song.title} className="size-16 sm:size-20 text-3xl" />
          <div className="min-w-0 flex-1">
            <h2 className="sign text-3xl sm:text-5xl truncate pb-0.5" title={now.song.title}>{now.song.title}</h2>
            <p className="truncate text-sm text-white/75" role="status">{status ?? [now.song.artist, `from ${now.song.byName}`].filter(Boolean).join(", ")}</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h2 className="sign text-4xl sm:text-5xl">The garage is quiet</h2><p className="text-white/75 mt-1">Add a song and it starts right away.</p></div>
          <button className="btn-main" onClick={onAdd}><Icon name="plus" size={18} />Add songs</button>
        </div>
      )}
      {now && <Seek music={music} now={now} disabled={!mayRun || now.waiting || !now.song.seconds} onSeek={(to) => session.act({ do: "seek", to })} />}
      <div className={`flex items-center gap-1 -mx-2 ${now ? "" : "mt-2"}`}>
        {now && mayRun && <>
          <button className="icon-btn" aria-label={now.playing ? "Pause" : "Play"} disabled={now.waiting} onClick={() => session.act({ do: now.playing ? "pause" : "play" })}><Icon name={now.playing || now.waiting ? "pause" : "play"} /></button>
          <button className="icon-btn" aria-label="Skip" title="Skip" onClick={() => session.act({ do: "skip" })}><Icon name="next" /></button></>}
        <button className="icon-btn" aria-label={volume ? "Mute" : "Unmute"} onClick={() => { if (volume) loud.current = volume; music.setVolume(volume ? 0 : loud.current || 0.8); }}><Icon name={volume ? "volume" : "muted"} /></button>
        <input type="range" min="0" max="1" step="0.02" aria-label="Volume" value={volume} onChange={(e) => music.setVolume(Number(e.target.value))} className="w-20 sm:w-28 accent-white" />
        <div className="flex-1" />
        {now?.song.kind === "youtube" && mayRun && <TapBeat session={session} now={now} />}
        {mayRun && <button className={`btn-quiet !h-10 !px-3.5 text-sm ${looking ? "!bg-white/20" : ""}`} aria-expanded={looking} onClick={onLook}><Icon name="lights" size={20} />Room look</button>}
      </div>
    </section>
  );
}

export const Cover = ({ url, title, className }) => url
  // eslint-disable-next-line @next/next/no-img-element
  ? <img src={url} alt="" className={`shrink-0 rounded-[4px] object-cover ${className}`} />
  : <span aria-hidden="true" className={`sign shrink-0 grid place-items-center rounded-[4px] bg-white/12 ${className}`}>{[...title][0]?.toUpperCase()}</span>;

function Seek({ music, now, disabled, onSeek }) {
  const root = useRef(null), input = useRef(null), clock = useRef(null), drag = useRef(null), length = now.song.seconds || 0;
  useEffect(() => {
    let frame, shown;
    const draw = () => {
      const at = drag.current ?? Math.min(Math.max(0, music.target()), length || 1e9);
      root.current.style.setProperty("--at", length ? at / length : 0);
      if (Math.floor(at) !== shown) {
        shown = Math.floor(at);
        clock.current.textContent = formatTime(at);
        input.current.setAttribute("aria-valuetext", formatTime(at));
        if (drag.current == null) input.current.value = at;
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [music, length]);
  const commit = () => { if (drag.current == null) return; const to = drag.current; onSeek(to); setTimeout(() => { if (drag.current === to) drag.current = null; }, 400); };
  return (
    <div className="flex items-center gap-3 mt-2 text-xs tabular-nums text-white/70">
      <span ref={clock} className="w-9" />
      <div ref={root} className="seek flex-1 [--color-accent:#fff]"><div className="rail" />
        <input ref={input} type="range" min="0" max={length || 1} step="0.1" defaultValue="0" aria-label="Position in the song" disabled={disabled}
          onInput={(e) => { drag.current = Number(e.target.value); }} onPointerUp={commit} onKeyUp={commit} onBlur={commit} /></div>
      <span className="w-9 text-right">{length ? formatTime(length) : ""}</span>
    </div>
  );
}

// We can't hear YouTube's sound, so someone with rhythm lends the lights theirs.
function TapBeat({ session, now }) {
  const taps = useRef([]), [count, setCount] = useState(0);
  const tap = () => {
    const at = performance.now(), list = taps.current;
    if (list.length && at - list[list.length - 1] > 2000) list.length = 0;
    list.push(at);
    if (list.length > 12) list.shift();
    setCount(list.length);
    if (list.length < 4) return;
    const gap = (list[list.length - 1] - list[0]) / (list.length - 1);
    session.act({ do: "tap", tap: { bpm: 60_000 / gap, at: session.music.target() } });
  };
  return <button className="btn-quiet !h-10 !px-3.5 text-sm" onPointerDown={tap} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && tap()}>
    {count > 0 && count < 4 ? `Keep tapping, ${4 - count} more` : now.song.tap ? `${Math.round(now.song.tap.bpm)} BPM, tap to fix` : "Tap the beat"}</button>;
}
