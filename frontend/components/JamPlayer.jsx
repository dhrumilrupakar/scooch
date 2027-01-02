"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { formatTime } from "@/lib/media";
import { Icon } from "./base";
import { Slider } from "./ui/slider";

export function NowPlaying({ session, state, mayRun, onAdd, compact, tools }) {
  const { jam, sound, covers, volume } = state, { now } = jam, { music } = session;
  const loud = useRef(0.8), stuck = now?.waiting && sound.asleep;
  const status = !now ? null : stuck ? "Press play to start" : now.waiting && now.song.kind === "youtube" ? "Waiting for YouTube…" : now.waiting || sound.loading || sound.progress != null
    ? sound.progress ? `Fetching the song, ${Math.round(sound.progress * 100)}%` : "Getting the song ready…"
    : sound.failed ? "This browser can't play this song's format" : !now.playing ? "Paused" : null;
  const act = (wish) => session.act(wish), by = (seconds) => act({ do: "seek", to: music.heard() + seconds });
  const ready = now && !now.waiting && now.song.seconds > 0;
  useMediaKeys(session, now, mayRun);
  const words = now && (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div key={now.song.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className={`flex min-w-0 gap-4 ${compact ? "items-center" : "items-end sm:gap-5"}`}>
        <Cover url={covers[now.song.id]} title={now.song.title} className={compact ? "size-12 sm:size-14 text-2xl" : "size-16 sm:size-24 text-3xl sm:text-5xl"} />
        <div className="min-w-0 flex-1">
          <h2 className={compact ? "sign text-xl sm:text-2xl truncate" : "sign text-[2.1rem] sm:text-6xl pb-1 line-clamp-2 sm:line-clamp-1 break-words"} title={now.song.title}>{now.song.title}</h2>
          <p className="truncate text-sm sm:text-base text-white/80" role="status">{status ?? [now.song.artist, `from ${now.song.byName}`].filter(Boolean).join(", ")}</p>
        </div>
      </motion.div>
    </AnimatePresence>);
  const small = "icon-btn !size-11 max-[430px]:!size-9", lit = (on) => `${small} ${on ? "!text-accent !bg-white/10" : ""}`;
  return (
    <section aria-label="Now playing" className="@container relative z-30 shrink-0 px-4 sm:px-6 lg:px-8 pb-1">
      {!now && (
        <div className="flex flex-wrap items-end justify-between gap-4 pb-3">
          <div><h2 className="display text-4xl sm:text-6xl">The garage is quiet</h2><p className="text-white/80 mt-1">Add a song and it starts right away.</p></div>
          <div className="flex flex-wrap gap-2">{mayRun && jam.past.length > 0 && <button className="btn-quiet !h-12 !px-6" onClick={() => act({ do: "again" })}><Icon name="replay" size={18} />Play it all again</button>}
            <button className="btn-main !h-12 !px-6" onClick={onAdd}><Icon name="plus" size={18} />Add songs</button></div>
        </div>)}
      {now && !compact && words}
      {now && <Seek music={music} now={now} disabled={!mayRun || !ready} onSeek={(to) => act({ do: "seek", to })} />}
      <div className={`mt-1 grid items-center gap-x-4 gap-y-1 ${now ? "" : "hidden"} ${compact ? "@min-[34rem]:grid-cols-[minmax(0,1fr)_auto] @min-[50rem]:grid-cols-[minmax(0,1fr)_auto_minmax(auto,1fr)]" : "sm:grid-cols-[minmax(0,1fr)_auto_minmax(auto,1fr)]"}`}>
        <div className={`min-w-0 ${compact ? "" : "max-sm:hidden"}`}>{now && compact && words}</div>
        {mayRun ? <div role="group" aria-label="Playback" className={`flex items-center justify-center gap-0.5 sm:gap-1.5 ${compact ? "@min-[34rem]:order-3 @min-[34rem]:col-span-2 @min-[50rem]:order-none @min-[50rem]:col-span-1" : ""}`}>
          <button className={lit(jam.shuffle)} aria-pressed={jam.shuffle} aria-label="Shuffle" title={jam.shuffle ? "Shuffle is on" : "Shuffle"} onClick={() => act({ do: "shuffle" })}><Icon name="shuffle" size={20} /></button>
          <button className={small} aria-label="Previous" title="Back to the start, or to the song before" disabled={now?.waiting && !jam.past.length} onClick={() => act({ do: "back" })}><Icon name="prev" size={24} /></button>
          <button className={small} aria-label="Back 10 seconds" title="Back 10 seconds" disabled={!ready} onClick={() => by(-10)}><Icon name="back10" size={24} /></button>
          <button className="btn-main !size-12 !p-0 active:!scale-90 disabled:opacity-40" aria-label={now?.playing ? "Pause" : "Play"} disabled={now?.waiting && !stuck} onClick={() => (stuck ? music.start() : act({ do: now.playing ? "pause" : "play" }))}><Icon name={now?.playing || (now?.waiting && !stuck) ? "pause" : "play"} size={26} /></button>
          <button className={small} aria-label="Forward 10 seconds" title="Forward 10 seconds" disabled={!ready} onClick={() => by(10)}><Icon name="on10" size={24} /></button>
          <button className={small} aria-label="Skip" title="Next song" onClick={() => act({ do: "skip" })}><Icon name="next" size={24} /></button>
          <button className={lit(jam.repeat !== "off")} aria-pressed={jam.repeat !== "off"} aria-label={REPEAT[jam.repeat]} title={REPEAT[jam.repeat]} onClick={() => act({ do: "repeat", repeat: { off: "all", all: "one", one: "off" }[jam.repeat] })}><Icon name={jam.repeat === "one" ? "repeat1" : "repeat"} size={20} /></button>
        </div> : <span className={compact ? "hidden @min-[50rem]:block" : "max-sm:hidden"} />}
        <div className="flex items-center justify-center gap-1 whitespace-nowrap @min-[34rem]:justify-end">
          {now?.song.kind === "youtube" && mayRun && <TapBeat session={session} now={now} />}
          <button className="icon-btn !size-11" aria-label={volume ? "Mute" : "Unmute"} onClick={() => { if (volume) loud.current = volume; music.setVolume(volume ? 0 : loud.current || 0.8); }}><Icon name={volume ? "volume" : "muted"} /></button>
          <Slider aria-label="Volume" min={0} max={1} step={0.02} value={[volume]} onValueChange={([v]) => music.setVolume(v)} className="w-20 xl:w-24 shrink-0 h-11" />
          {tools}
        </div>
      </div>
    </section>
  );
}
const REPEAT = { off: "Repeat is off", all: "Repeating the queue", one: "Repeating this song" };

// The play, next and previous keys on a keyboard, headset or lock screen.
function useMediaKeys(session, now, mayRun) {
  useEffect(() => {
    const keys = navigator.mediaSession;
    if (!keys) return;
    const may = mayRun && now, set = (name, wish) => { try { keys.setActionHandler(name, may ? () => session.act(wish) : null); } catch {} };
    try { keys.metadata = now ? new MediaMetadata({ title: now.song.title, artist: now.song.artist }) : null; keys.playbackState = now?.playing ? "playing" : now ? "paused" : "none"; } catch {}
    set("play", { do: "play" }); set("pause", { do: "pause" }); set("nexttrack", { do: "skip" }); set("previoustrack", { do: "back" });
  }, [session, now?.song.id, now?.playing, mayRun]); // eslint-disable-line
}

export const Cover = ({ url, title, className }) => url
  // eslint-disable-next-line @next/next/no-img-element
  ? <img src={url} alt="" className={`shrink-0 rounded-[14px] object-cover shadow-[0_8px_30px_#00000080] ${className}`} />
  : <span aria-hidden="true" className={`sign shrink-0 grid place-items-center rounded-[14px] glass ${className}`}>{[...title][0]?.toUpperCase()}</span>;

function Seek({ music, now, disabled, onSeek }) {
  const root = useRef(null), input = useRef(null), clock = useRef(null), drag = useRef(null), length = now.song.seconds || 0;
  useEffect(() => {
    let frame, shown;
    const draw = () => {
      const at = drag.current ?? Math.min(music.heard(), length || 1e9);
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
  // The handle stays where it was let go until the room has jumped there.
  const commit = () => { if (drag.current == null) return; const to = drag.current; onSeek(to); setTimeout(() => { if (drag.current === to) drag.current = null; }, 1500); };
  useEffect(() => { drag.current = null; }, [now.at, now.song.id]);
  return (
    <div className="flex items-center gap-3 mt-2 text-sm tabular-nums text-white/70">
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
    session.act({ do: "tap", tap: { bpm: 60_000 / gap, at: session.music.heard() } });
  };
  return <button className="btn-quiet !h-10 !px-4 text-sm" onPointerDown={tap} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && tap()}>
    {count > 0 && count < 4 ? `Keep tapping, ${4 - count} more` : now.song.tap ? `${Math.round(now.song.tap.bpm)} BPM, tap to fix` : "Tap the beat"}</button>;
}
