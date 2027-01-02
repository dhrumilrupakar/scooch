"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { takeOver } from "@/lib/handoff";
import { Lights } from "@/lib/music/lights";
import { BACKDROPS, LOOKS } from "@/lib/music/camera";
import { ACCEPT_SONGS } from "@/lib/music/rules";
import { FaceButtons, Tile, Voices } from "./Faces";
import { LookPanel } from "./JamLook";
import { NowPlaying } from "./JamPlayer";
import { Queue } from "./JamQueue";
import { Check, ConfirmButton, Invite, useWakeLock } from "./Room";
import { Chat, People } from "./Sidebar";
import { Centered, Icon, Menu, Options } from "./ui";

export default function JamRoom({ session, onEnded }) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const { music } = session, { jam, ended, sound } = state;
  const isHost = session.seat.role === "host", mayRun = isHost || jam.open;
  const connected = isHost || state.status === "connected";
  const [tab, setTab] = useState("queue");
  const [panel, setPanel] = useState(true);
  const [looking, setLooking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [seen, setSeen] = useState(0);
  const picker = useRef(null);

  useEffect(() => { if (ended) onEnded(); }, [ended]); // eslint-disable-line
  useEffect(() => { const files = takeOver(); if (files?.length) music.addFiles(files); }, [music]);
  useWakeLock(!ended);
  // Any touch is enough permission to make sound.
  useEffect(() => {
    const wake = () => music.wake();
    addEventListener("pointerdown", wake); addEventListener("keydown", wake);
    if (navigator.userActivation?.hasBeenActive) wake();
    return () => { removeEventListener("pointerdown", wake); removeEventListener("keydown", wake); };
  }, [music]);
  const company = isHost && Object.values(state.peers).some((p) => p.status === "connected");
  useEffect(() => {
    if (!company || ended) return;
    const warn = (e) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [company, ended]);
  const talk = state.chat.filter((m) => !m.system).length;
  useEffect(() => { if (tab === "chat") setSeen(talk); }, [tab, talk]);

  if (ended) {
    const title = { removed: "You’re no longer in this room", closed: "The host closed the garage", left: isHost ? "Garage closed" : "You left the garage" }[ended];
    return <Centered title={title} app="music"><a className="btn-main" href="/music">Open your own</a></Centered>;
  }
  const song = jam.now?.song;
  return (
    <div id="room" className="relative h-dvh flex flex-col overflow-clip bg-black"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); if (connected) music.addFiles([...e.dataTransfer.files]); }}>
      <Stage session={session} />
      <header className="relative z-40 h-14 shrink-0 flex items-center gap-1 pl-4 pr-2 bg-gradient-to-b from-black/60 to-transparent">
        <h1 className="sign text-2xl truncate flex-1 min-w-0">{state.room?.name}</h1>
        <FaceButtons session={session} faces={state.faces} />
        {state.faces.cam && <CameraMenu music={music} camera={state.camera} />}
        <Invite />
        <Menu label="Room settings" trigger={<Icon name="gear" />} className="right-0 top-12 w-80 !p-4 space-y-4">
          {isHost && <Check label="Let everyone run the room" note="Play, skip and change the lights" checked={jam.open} onChange={(e) => session.setOpen(e.target.checked)} />}
          {isHost && <Lock session={session} state={state} />}
          <Check label="Calm lights" note="Just for you: color without flashing" checked={state.calm} onChange={(e) => music.setCalm(e.target.checked)} />
          <Check label="Lower the music when someone talks" checked={state.dip} onChange={(e) => music.setDip(e.target.checked)} />
          <p className="text-sm text-dim">Room code <span className="text-ink font-semibold tracking-wider select-all">{session.seat.code}</span></p>
        </Menu>
        <button className="icon-btn hidden lg:grid" onClick={() => setPanel(!panel)} aria-pressed={panel} aria-label={panel ? "Hide side panel" : "Show side panel"} title={panel ? "Hide side panel" : "Show side panel"}><Icon name="queue" /></button>
        {isHost ? <ConfirmButton label="Close room" question="Close the garage for everyone?" onConfirm={() => session.closeRoom()} />
          : <ConfirmButton label="Leave" question="Leave the garage?" onConfirm={() => session.leave()} />}
      </header>
      <Voices session={session} state={state} />
      <Messages session={session} state={state} isHost={isHost} />
      <div className="relative flex-1 min-h-0 flex flex-col lg:flex-row">
        <main className="relative z-10 min-w-0 flex-[1.1] lg:flex-1 min-h-0 flex flex-col">
          <Crew session={session} state={state} youtube={song?.kind === "youtube"} />
          {looking && mayRun && <LookPanel session={session} state={state} onClose={() => setLooking(false)} />}
          <Reactions list={state.reactions} />
          {song && sound.asleep && <button className="btn-main absolute z-30 left-1/2 top-1/2 -translate-1/2 !h-14 !px-7 text-lg" onClick={() => music.wake()}><Icon name="volume" />Tap to listen</button>}
          <NowPlaying session={session} state={state} mayRun={mayRun} looking={looking} onLook={() => setLooking(!looking)} onAdd={() => picker.current.click()} />
        </main>
        <aside className={`min-h-0 flex-1 lg:flex-none flex flex-col bg-black/55 backdrop-blur-xl overflow-hidden transition-[width] duration-300 ease-out ${panel ? "lg:w-[360px]" : "lg:w-0"}`}>
          <div className="w-full lg:w-[360px] flex-1 min-h-0 flex flex-col">
            <People session={session} state={state} isHost={isHost} />
            <div role="tablist" className="shrink-0 flex px-2 pt-1 border-b border-white/8">
              {[["queue", `Up next${jam.queue.length ? ` (${jam.queue.length})` : ""}`], ["chat", "Chat"]].map(([id, label]) => (
                <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                  className={`relative px-3 h-11 text-sm font-semibold transition-colors ${tab === id ? "text-ink shadow-[inset_0_-2px_0_#fff]" : "text-dim hover:text-ink"}`}>{label}
                  {id === "chat" && tab !== "chat" && talk > seen && <span className="ml-1.5 inline-block size-2 rounded-full bg-[#ff8a1f]" aria-label="New messages" />}</button>))}
            </div>
            {tab === "queue" ? <Queue session={session} state={state} isHost={isHost} mayRun={mayRun} connected={connected} onPick={() => picker.current.click()} />
              : <Chat session={session} state={state} isHost={isHost} connected={connected} />}
          </div>
        </aside>
      </div>
      <input ref={picker} type="file" multiple accept={ACCEPT_SONGS} className="hidden" aria-label="Choose songs" onChange={(e) => { music.addFiles([...e.target.files]); e.target.value = ""; }} />
      {dragging && <div className="absolute inset-0 z-50 grid place-items-center bg-black/60 pointer-events-none"><p className="sign text-6xl">Drop it in the queue</p></div>}
    </div>
  );
}

function Stage({ session }) {
  const canvas = useRef(null), { music } = session;
  useEffect(() => {
    const lights = (music.lights = new Lights(canvas.current, () => {
      const { jam, picture, calm } = session.getState();
      return { look: jam.look.scene === "picture" && picture?.id !== jam.look.picture?.id ? { ...jam.look, scene: "garage" } : jam.look, pulse: music.pulse(), picture: picture?.url, calm };
    }));
    lights.wanted = session.getState().camera.backdrop === "room";
    return () => { lights.stop(); if (music.lights === lights) music.lights = null; };
  }, [session, music]);
  return <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />;
}

function Messages({ session, state, isHost }) {
  const text = state.faces.error || state.notice;
  const waiting = !isHost && state.status !== "connected" && (state.status === "waiting" ? "The host is away. The song keeps playing, and the queue comes back when they do."
    : state.attempts > 2 ? "Still trying to reach the host. Your network or theirs may be blocking direct connections." : "Connecting to the room…");
  return <>
    {waiting && <p role="status" className="relative z-30 bg-black/60 px-4 py-2.5 text-sm text-warn">{waiting}</p>}
    {!state.serverOk && !waiting && <p role="status" className="relative z-30 bg-black/60 px-4 py-2 text-sm text-warn">Server unreachable, retrying. The music carries on.</p>}
    {text && <div role="alert" className="relative z-30 flex items-center gap-3 bg-raised px-4 py-2 text-sm"><p className="flex-1">{text}</p>
      <button className="icon-btn !size-8" aria-label="Dismiss" onClick={() => { session.faces.set({ error: null }); session.set({ notice: null }); }}><Icon name="close" size={16} /></button></div>}
  </>;
}

// People with a camera on stand in the middle of the room; everyone else is a name along the bottom.
function Crew({ session, state, youtube }) {
  const { faces } = state, me = session.seat.id;
  const everyone = state.people.map((p) => (p.id === me ? { ...p, cam: faces.cam, mic: faces.mic, self: true } : p));
  const seen = everyone.filter((p) => p.cam), rest = everyone.filter((p) => !p.cam);
  // As large as the free space allows, whatever the shape of the window.
  const count = seen.length || 1, columns = count <= 2 ? count : count <= 4 ? 2 : 3, rows = Math.ceil(count / columns);
  const width = youtube ? "8.500rem" : `min(${count === 1 ? 30 : 22}rem, ${94 / columns - 1}cqw, calc((100cqh - 4.500rem) / ${rows} * 1.3))`;
  return (
    <div className="flex-1 min-h-0 [container-type:size] flex flex-col items-center justify-center gap-3 p-3 overflow-hidden">
      {youtube && <TubeBox music={session.music} />}
      <div role="group" aria-label="Cameras" style={{ "--tile": width }} className={`flex flex-wrap justify-center gap-2.5 w-full ${seen.length ? "" : "hidden"}`}>
        {seen.map((p) => <Tile key={p.id} person={p} stream={p.self ? faces.self : faces.streams[p.id]?.video} speaking={faces.speaking.includes(p.id)}
          problem={p.self ? null : { blocked: "Can’t connect", connecting: "Connecting…" }[faces.links[p.id] ?? "connecting"]} className="!w-[var(--tile)]" />)}
      </div>
      <ul aria-label="Listening" className={`flex flex-wrap justify-center gap-2 ${seen.length || youtube ? "" : "mt-auto mb-2"}`}>
        {rest.map((p) => <li key={p.id} className={`flex items-center gap-1.5 rounded-full bg-black/55 px-3 h-8 text-sm backdrop-blur ${faces.speaking.includes(p.id) ? "shadow-[inset_0_0_0_2px_#fff]" : ""}`}>
          {p.mic && <Icon name="mic" size={14} />}{p.self ? "You" : p.name}</li>)}
      </ul>
    </div>
  );
}

function TubeBox({ music }) {
  const box = useRef(null);
  useEffect(() => { music.tube.mount(box.current); return () => music.tube.unmount(); }, [music]);
  // YouTube asks for its player to be fully visible and at least 200 pixels high.
  return <div ref={box} className="w-full max-w-[min(44rem,calc(46dvh*1.78))] min-w-[356px] aspect-video min-h-[200px] shrink-0 overflow-hidden rounded-[6px] bg-black" />;
}

const Reactions = ({ list }) => (
  <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
    {list.map((r) => <div key={r.id} className="float-up absolute bottom-36 text-center" style={{ left: `${r.x}%` }}><div className="text-5xl">{r.emoji}</div><div className="text-xs bg-black/60 rounded px-1.5">{r.name}</div></div>)}
  </div>);

function CameraMenu({ music, camera }) {
  return (
    <Menu label="Camera look" trigger={<Icon name="mask" />} className="right-0 top-12 w-64 max-h-[70dvh] overflow-y-auto">
      <p className="px-3 pt-2 pb-1 text-sm text-dim">Look</p>
      <Options value={camera.look} options={LOOKS} onPick={(look) => music.setCamera({ look })} />
      <p className="px-3 pt-3 pb-1 text-sm text-dim">Behind you{camera.busy ? ", getting ready…" : ""}</p>
      <Options value={camera.backdrop} options={BACKDROPS} onPick={(backdrop) => music.setCamera({ backdrop })} />
    </Menu>
  );
}

function Lock({ session, state }) {
  const [error, setError] = useState("");
  return <><Check label="Lock the room" note="No one new can join" checked={Boolean(state.room?.locked)} onChange={async (e) => { setError(""); try { await session.setLocked(e.target.checked); } catch (err) { setError(err.message); } }} />
    {error && <p role="alert" className="text-sm text-bad">{error}</p>}</>;
}
