"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { formatTime } from "@/lib/media";
import { Icon } from "./base";
import { Slider } from "./ui/slider";

export function NowPlaying({ session, state, mayRun, onAdd }) {
  const { jam, sound, covers, volume } = state, { now } = jam, { music } = session;
  const loud = useRef(0.8);
  const status = !now ? null : now.waiting || sound.loading || sound.progress != null
    ? sound.progress ? `Fetching the song, ${Math.round(sound.progress * 100)}%` : "Getting the song ready…"
    : sound.failed ? "This browser can't play this song's format" : !now.playing ? "Paused" : null;
  const run = now && mayRun;
  return (
    <section aria-label="Now playing" className="relative z-30 shrink-0 px-4 sm:px-6 lg:px-8 pb-1">
      {now ? <>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={now.song.id} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="flex items-end gap-4 sm:gap-5">
            <Cover url={covers[now.song.id]} title={now.song.title} className="size-16 sm:size-24 text-3xl sm:text-5xl" />
            <div className="min-w-0 flex-1">
              <h2 className="sign text-[2.100rem] sm:text-6xl line-clamp-2 sm:line-clamp-1 break-words" title={now.song.title}>{now.song.title}</h2>
              <p className="truncate text-sm sm:text-base text-white/80" role="status">{status ?? [now.song.artist, `from ${now.song.byName}`].filter(Boolean).join(", ")}</p>
            </div>
          </motion.div>
        </AnimatePresence>
        <Seek music={music} now={now} disabled={!mayRun || now.waiting || !now.song.seconds} onSeek={(to) => session.act({ do: "seek", to })} />
      </> : (
        <div className="flex flex-wrap items-end justify-between gap-4 pb-3">
          <div><h2 className="sign text-5xl sm:text-6xl">The garage is quiet</h2><p className="text-white/80 mt-1">Add a song and it starts right away.</p></div>
          <button className="btn-main !h-12 !px-6" onClick={onAdd}><Icon name="plus" size={18} />Add songs</button>
        </div>
      )}
      <div className={`flex items-center gap-1.5 mt-1 ${now ? "" : "hidden"}`}>
        {run && <>
          <button className="grid size-12 place-items-center rounded-full bg-ink text-bg transition duration-200 hover:opacity-88 active:scale-90 disabled:opacity-40" aria-label={now.playing ? "Pause" : "Play"} disabled={now.waiting} onClick={() => session.act({ do: now.playing ? "pause" : "play" })}><Icon name={now.playing || now.waiting ? "pause" : "play"} size={26} /></button>
          <button className="icon-btn !size-11" aria-label="Skip" title="Skip" onClick={() => session.act({ do: "skip" })}><Icon name="next" size={24} /></button></>}
        <button className="icon-btn !size-11" aria-label={volume ? "Mute" : "Unmute"} onClick={() => { if (volume) loud.current = volume; music.setVolume(volume ? 0 : loud.current || 0.8); }}><Icon name={volume ? "volume" : "muted"} /></button>
        <Slider aria-label="Volume" min={0} max={1} step={0.02} value={[volume]} onValueChange={([v]) => music.setVolume(v)} className="w-24 sm:w-32 h-11" />
        <div className="flex-1" />
        {now?.song.kind === "youtube" && mayRun && <TapBeat session={session} now={now} />}
      </div>
    </section>
  );
}

export const Cover = ({ url, title, className }) => url
  // eslint-disable-next-line @next/next/no-img-element
  ? <img src={url} alt="" className={`shrink-0 rounded-[6px] object-cover shadow-[0_8px_30px_#00000080] ${className}`} />
  : <span aria-hidden="true" className={`sign shrink-0 grid place-items-center rounded-[6px] bg-white/14 ${className}`}>{[...title][0]?.toUpperCase()}</span>;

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
    <div className="flex items-center gap-3 mt-3 text-sm tabular-nums text-white/70">
      <span ref={clock} className="w-10" />
      <div ref={root} className="seek flex-1 "><div className="rail" />
        <input ref={input} type="range" min="0" max={length || 1} step="0.1" defaultValue="0" aria-label="Position in the song" disabled={disabled}
          onInput={(e) => { drag.current = Number(e.target.value); }} onPointerUp={commit} onKeyUp={commit} onBlur={commit} /></div>
      <span className="w-10 text-right">{length ? formatTime(length) : ""}</span>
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
  return <button className="btn-quiet text-sm backdrop-blur" onPointerDown={tap} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && tap()}>
    {count > 0 && count < 4 ? `Keep tapping, ${4 - count} more` : now.song.tap ? `${Math.round(now.song.tap.bpm)} BPM, tap to fix` : "Tap the beat"}</button>;
}
