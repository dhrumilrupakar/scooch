"use client";
import { useEffect, useRef, useState } from "react";
import { ACCEPT, formatTime } from "@/lib/media";
import { QUALITIES } from "@/lib/rtc";
import { FaceButtons } from "./Faces";
import { PictureMenu, SoundMenu, SubtitleLine, SubtitleMenu, pictureStyle, usePreference } from "./Viewing";
import { Icon, Menu, Options } from "./base";
import { Light } from "./Light";

export function HostStage({ video, session, state, full, grow }) {
  const picker = useRef(null);
  const [dragging, setDragging] = useState(false);
  const { file, playback, problem, resume } = state;
  useEffect(() => session.attach(video.current), [session]);
  const choose = (files) => { if (files?.[0]) session.openFile(files[0]); };

  return (
    <Frame video={video} full={full} grow={grow} session={session} state={state} media={file && { title: file.name, ...playback }}
      canControl={Boolean(file)} onPick={() => picker.current.click()}
      dropProps={{
        onDragOver: (e) => { e.preventDefault(); setDragging(true); },
        onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); },
        onDrop: (e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files); },
      }}
      above={<Notice problem={problem} onClose={file ? () => session.set({ problem: null }) : null} />}>
      <input ref={picker} type="file" accept={ACCEPT} className="hidden" aria-label="Choose a video or audio file"
        onChange={(e) => { choose(e.target.files); e.target.value = ""; }} />
      {(!file || dragging) && (
        <div className={`absolute inset-0 z-20 flex flex-col justify-end items-start p-6 sm:p-10 overflow-hidden`}>
          <Light glow={dragging ? 1.3 : 0.85} /><div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent" />
          <div className="relative">{dragging ? <p className="display text-5xl sm:text-7xl">Let it go here</p> : <>
            <h2 className="display !leading-[1.04] text-4xl sm:text-6xl text-balance max-w-[16ch] break-words">{resume ? `Choose “${resume.name}” to carry on from ${formatTime(resume.time)}` : "Choose something to watch"}</h2>
            <p className="mt-4 text-white/80">MP4, MKV, MP3 and more. The file stays on this computer.</p>
            <button className="btn-main mt-6" onClick={() => picker.current.click()}>Choose a file</button>
          </>}</div>
        </div>
      )}
    </Frame>
  );
}

export function ViewerStage({ video, session, state, full, grow }) {
  const [needsTap, setNeedsTap] = useState(false);
  const { stream, media, status, attempts, people } = state;
  const host = people.find((p) => p.role === "host")?.name ?? "the host";

  useEffect(() => {
    const v = video.current;
    if (!stream || v.srcObject === stream) return;
    v.srcObject = stream;
    v.play().catch((error) => {
      if (error.name !== "NotAllowedError") return; // replaced by a newer stream
      // Browsers block sound until you interact with the page: show the picture meanwhile.
      v.muted = true; v.play().catch(() => {}); setNeedsTap(true);
    });
  }, [stream, video]);
  useEffect(() => { // phones pause video when the app goes to the background
    const resume = () => { if (!document.hidden && video.current.srcObject) video.current.play().catch(() => {}); };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, []);

  let cover = null;
  if (status === "waiting") cover = <><span className="drop mb-3" aria-hidden="true" /><p>{host} isn't here right now. This starts again when they're back.</p></>;
  else if (status === "connecting") cover = <><span className="drop mb-3" aria-hidden="true" /><p>{attempts > 1 && media ? "Reconnecting…" : `Connecting to ${host}…`}</p>
    {attempts > 2 && <p className="text-sm text-dim max-w-sm">This is taking longer than usual. One of your networks may be blocking direct connections. Switching from office or school Wi-Fi to a home network or phone hotspot often helps.</p>}</>;
  else if (!media?.title) cover = <p>You're in. {host} is choosing something to watch.</p>;
  else if (media.ended) cover = <p>That's the end.</p>;

  return (
    <Frame video={video} full={full} grow={grow} session={session} state={state} media={media?.title ? media : null}
      canControl={status === "connected" && Boolean(media?.viewersControl)}>
      {cover && <div role="status" className="absolute inset-0 z-10 grid place-content-center justify-items-center gap-3 text-center text-xl font-light text-balance p-6 bg-black/70 backdrop-blur-2xl">{cover}</div>}
      {!cover && media?.paused && <span className="absolute left-6 top-5 text-xl font-light pointer-events-none [text-shadow:0_1px_12px_#000]">Paused</span>}
      {needsTap && !cover && <button className="btn-main absolute z-20 left-1/2 top-6 -translate-x-1/2" onClick={() => { video.current.muted = false; video.current.play(); setNeedsTap(false); }}><Icon name="volume" />Turn on sound</button>}
    </Frame>
  );
}

function Frame({ full, grow, video, session, state, media, canControl, onPick, dropProps, above, children }) {
  const timer = useRef(null), clock = useRef(null);
  const [idle, setIdle] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const isHost = Boolean(onPick);
  const [shape, setShape] = usePreference("picture", "original");
  const [textSize, setTextSize] = usePreference("subtitle-size", 1);
  // The host's slider changes their own speakers only; what viewers hear never depends on it.
  const level = isHost ? (state.muted ? 0 : state.volume) : muted ? 0 : volume;
  const setLevel = (value) => { if (isHost) session.setVolume(value); else { video.current.volume = value; video.current.muted = false; } };

  const wake = () => { setIdle(false); clearTimeout(timer.current); timer.current = setTimeout(() => setIdle(true), 3000); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { // other code can mute the element, so follow it rather than assume
    const v = video.current, sync = () => { setVolume(v.volume); setMuted(v.muted); };
    v.addEventListener("volumechange", sync);
    return () => v.removeEventListener("volumechange", sync);
  }, [video]);

  const toggle = () => canControl && session.control(media.paused || media.ended ? "play" : "pause");
  const mute = () => { if (isHost) session.toggleMute(); else video.current.muted = !video.current.muted; };
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.fullscreenEnabled) document.getElementById("room").requestFullscreen().catch(() => {});
    else video.current.webkitEnterFullscreen?.(); // iPhone
  };
  useEffect(() => {
    const keys = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, textarea, select, button, summary, [role=dialog], [role=alertdialog]")) return;
      const skip = (s) => canControl && session.control("seek", media.time + s);
      const action = { " ": toggle, k: toggle, f: fullscreen, m: mute, ArrowLeft: () => skip(-10), ArrowRight: () => skip(10) }[e.key];
      if (action) { e.preventDefault(); wake(); action(); }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  const hide = idle && media && !media.paused;
  return <>
    {above}
    <div {...dropProps} onPointerMove={wake} onPointerDown={wake} onFocus={wake}
      className={`relative min-h-0 overflow-hidden lg:ml-4 lg:mr-3 lg:rounded-[22px] bg-black/45 lg:shadow-[0_0_0_1px_#ffffff1a,0_30px_80px_-30px_#000] [container-type:size] ${full ? "flex-1 lg:!mx-0 lg:!rounded-none lg:!shadow-none" : grow ? "flex-1" : "aspect-video lg:aspect-auto lg:flex-1"} ${hide ? "cursor-none" : ""}`}>
      <video ref={video} playsInline autoPlay={!isHost} className="absolute inset-0 m-auto size-full" style={pictureStyle(shape)} />
      {media && !media.hasVideo && (
        <div className="absolute inset-0 flex items-center p-6 sm:p-10 bg-black/40">
          <p className="display !leading-[1.06] text-4xl sm:text-7xl break-words pb-2 min-w-0 max-w-[20ch] line-clamp-4">{media.title}</p>
        </div>
      )}
      {media && <SubtitleLine session={session} captions={state.captions} size={textSize} raised={!hide} />}
      {children}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
        {state.reactions.map((r) => <div key={r.id} className="float-up absolute bottom-20 text-center" style={{ left: `${r.x}%` }}>
          <div className="text-4xl">{r.emoji}</div><div className="text-xs bg-black/60 rounded-full px-2 py-0.5">{r.name}</div></div>)}
      </div>
      {media && (
        <div className={`absolute inset-x-0 bottom-0 z-30 max-sm:bg-gradient-to-t max-sm:from-black/85 max-sm:via-black/45 max-sm:to-transparent px-3 pb-1.5 max-sm:pt-16 sm:inset-x-4 sm:bottom-4 sm:rounded-[26px] sm:px-5 sm:pt-2.5 sm:pb-2 player transition-opacity duration-500 ${hide ? "opacity-0 focus-within:opacity-100 has-data-[state=open]:opacity-100" : ""}`}>
          <Seek media={media} clock={clock} disabled={!canControl} onSeek={(t) => session.control("seek", t)} />
          <div className="flex items-center gap-0.5 -mx-2">
            {canControl && <button className="icon-btn !size-11 !text-white" onClick={toggle} aria-label={media.ended ? "Play again" : media.paused ? "Play" : "Pause"}>
              <Icon name={media.ended ? "replay" : media.paused ? "play" : "pause"} size={26} /></button>}
            <button className="icon-btn" onClick={mute} aria-label={level ? "Mute" : "Unmute"}><Icon name={level ? "volume" : "muted"} /></button>
            <div className="seek w-20 hidden sm:flex" style={{ "--at": level, "--seek": "#fff" }}><div className="rail" />
              <input type="range" min="0" max="1" step="0.02" aria-label="Volume" value={level}
                onChange={(e) => setLevel(Number(e.target.value))} /></div>
            <span className="text-sm tabular-nums px-3 whitespace-nowrap"><span ref={clock}>{formatTime(media.time)}</span><span className="text-white/60"> / {formatTime(media.duration)}</span></span>
            <span className="flex-1" />
            {full && <FaceButtons session={session} faces={state.faces} />}
            <SubtitleMenu session={session} captions={state.captions} isHost={isHost} size={textSize} onSize={setTextSize} />
            {isHost && <SoundMenu session={session} sound={state.sound} />}
            {media.hasVideo && <PictureMenu shape={shape} onShape={setShape} />}
            {isHost && <>
              <Picker label="Speed" value={media.rate} onPick={(v) => session.control("rate", v)} options={[2, 1.5, 1.25, 1, 0.75, 0.5].map((r) => [r, `${r}×`])} />
              <Picker label="Quality sent to viewers" value={state.quality} onPick={(v) => session.setQuality(v)} options={["2160", "1440", "1080", "720", "auto"].map((k) => [k, QUALITIES[k].label])} />
              <button className="icon-btn" onClick={onPick} aria-label="Choose another file" title="Choose another file"><Icon name="file" /></button>
            </>}
            <button className="icon-btn" onClick={fullscreen} aria-label="Full screen" title="Full screen"><Icon name="full" /></button>
          </div>
        </div>
      )}
    </div>
  </>;
}

const Picker = ({ label, value, options, onPick }) => (
  <Menu label={label} trigger={options.find(([v]) => v === value)?.[1] ?? value} className="w-auto min-w-40">
    {(close) => <Options value={value} options={options} onPick={(v) => { onPick(v); close(); }} />}
  </Menu>
);

// Viewers hear the position once a second. Counting between updates keeps the bar gliding.
function Seek({ media, clock, disabled, onSeek }) {
  const root = useRef(null), input = useRef(null), drag = useRef(null), latest = useRef(media);
  latest.current = media;
  const max = media.duration || 1;
  useEffect(() => {
    let frame, shown;
    const draw = () => {
      const m = latest.current;
      const moved = m.paused || m.ended ? 0 : ((performance.now() - m.heardAt) / 1000) * m.rate;
      const at = drag.current ?? Math.min(m.time + Math.min(moved, 3), m.duration || 1);
      root.current.style.setProperty("--at", at / (m.duration || 1));
      if (Math.floor(at) !== shown) {
        shown = Math.floor(at);
        if (clock.current) clock.current.textContent = formatTime(at);
        input.current.setAttribute("aria-valuetext", formatTime(at));
        if (drag.current == null) input.current.value = at;
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [clock]);
  const commit = () => {
    if (drag.current == null) return;
    const to = drag.current;
    onSeek(to);
    setTimeout(() => { if (drag.current === to) drag.current = null; }, 400); // hold until the jump has happened
  };
  return <div ref={root} className="seek"><div className="rail" />
    <input ref={input} type="range" aria-label="Position" min="0" max={max} step="0.1" defaultValue={media.time} disabled={disabled}
      onInput={(e) => { drag.current = Number(e.target.value); }} onPointerUp={commit} onKeyUp={commit} onBlur={commit} /></div>;
}

function Notice({ problem, onClose }) {
  const [copied, setCopied] = useState(false);
  if (!problem) return null;
  const copy = async () => { try { await navigator.clipboard.writeText(problem.command); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {} };
  return (
    <div role="alert" className="relative z-30 mx-4 mb-3 flex gap-3 glass-deep rounded-[22px] p-4.5">
      <div className="flex-1 min-w-0 space-y-2 text-sm">
        <p>{problem.text}</p>
        {problem.command && <div className="flex gap-2"><code className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap rounded-[12px] bg-black/40 px-3 py-2 font-mono text-xs select-all">{problem.command}</code>
          <button className="btn-quiet !h-8 !px-3 text-xs" onClick={copy}>{copied ? "Copied" : "Copy"}</button></div>}
        {problem.command && <p className="text-dim">Run it in a terminal from the file's folder. It needs the free tool FFmpeg.</p>}
      </div>
      {onClose && <button className="icon-btn" aria-label="Dismiss" onClick={onClose}><Icon name="close" size={18} /></button>}
    </div>
  );
}

const mbps = (kbps) => `${(kbps / 1000).toFixed(1)} Mbps`;

// How things are going, in one line for under the room's name, with the numbers for whoever wants them.
export function health(state, isHost) {
  return isHost ? hostHealth(state) : viewerHealth(state);
}

function hostHealth(state) {
  const live = Object.values(state.peers).filter((p) => p.status === "connected" && p.stats);
  const stuck = state.people.filter((p) => state.peers[p.id]?.stuck).map((p) => p.name);
  const blocked = stuck.length > 0 && `${stuck.join(", ")} can’t connect: one of your networks is blocking it. Try a phone hotspot or other Wi-Fi, on either side.`;
  if (!live.length) return { tone: "off", text: state.people.length > 1 ? "Connecting your friends…" : "Nobody’s here yet. Send the invite.", warning: blocked };
  const playing = state.file && !state.playback.paused && state.playback.hasVideo;
  const lower = state.quality === "720" ? "Fewer viewers would help." : "Choosing 720p may look steadier.";
  const limits = live.map((p) => p.stats.limit);
  const slow = playing && (limits.includes("cpu") ? `Your laptop is working at its limit. ${lower} Plugging in the charger helps too.`
    : limits.includes("bandwidth") && `Your upload speed is limiting quality. ${lower}`);
  return { tone: blocked || slow ? "warn" : "good", text: `${live.length} watching`, warning: blocked || slow,
    details: [["Sending", mbps(live.reduce((sum, p) => sum + p.stats.kbps, 0))], ...live.map((p) => [state.people.find((q) => q.id === p.id)?.name ?? "Friend", p.stats.height ? `${p.stats.height}p` : "Sound only"])] };
}

function viewerHealth(state) {
  const { stats, status, media } = state;
  if (status !== "connected" || !stats) return { tone: status === "connected" ? "good" : "off", text: status === "connected" ? "Good connection" : status === "waiting" ? "The host is away" : "Connecting…" };
  const [tone, text] = stats.loss > 5 || stats.rtt > 400 ? ["bad", "Weak connection"] : stats.loss > 1.5 || stats.rtt > 200 ? ["warn", "Fair connection"] : ["good", "Good connection"];
  return { tone, text, details: [...(media?.hasVideo && !media.paused && stats.height > 0 ? [["Picture", `${stats.width}×${stats.height}`], ["Frames", `${stats.fps} a second`]] : []),
    ["Receiving", mbps(stats.kbps)], ["Lost on the way", `${stats.loss.toFixed(1)}%`], ["Route", stats.relay ? "Through relay" : "Direct"]] };
}
