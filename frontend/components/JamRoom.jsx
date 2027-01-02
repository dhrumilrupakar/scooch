"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { takeOver } from "@/lib/handoff";
import { BACKDROPS, LOOKS } from "@/lib/music/camera";
import { Lights } from "@/lib/music/lights";
import { ACCEPT_SONGS } from "@/lib/music/rules";
import { Icon, Initial, Menu, Options, Toggle } from "./base";
import { Tile } from "./Faces";
import { LookPanel } from "./JamLook";
import { NowPlaying } from "./JamPlayer";
import { Queue } from "./JamQueue";
import { Scene } from "./Places";
import { LockToggle, RoomShell, Status, useLeaveWarning, useWakeLock, useWide } from "./RoomShell";

export default function JamRoom({ session, onEnded }) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const { music } = session, { jam, ended, sound } = state;
  const isHost = session.seat.role === "host", mayRun = isHost || jam.open;
  const connected = isHost || state.status === "connected", wide = useWide();
  const [panel, setPanel] = useState(null), [dragging, setDragging] = useState(false);
  const picker = useRef(null);

  useEffect(() => { if (wide) setPanel((p) => p ?? "queue"); }, [wide]); // a phone starts with the room itself
  useEffect(() => { if (ended) onEnded(); }, [ended]); // eslint-disable-line
  useEffect(() => { const files = takeOver(); if (files?.length) music.addFiles(files); }, [music]);
  useWakeLock(!ended);
  useLeaveWarning(isHost && !ended && Object.values(state.peers).some((p) => p.status === "connected"));
  // Any touch is enough permission to make sound.
  useEffect(() => {
    const wake = () => music.wake();
    addEventListener("pointerdown", wake); addEventListener("keydown", wake);
    if (navigator.userActivation?.hasBeenActive) wake();
    return () => { removeEventListener("pointerdown", wake); removeEventListener("keydown", wake); };
  }, [music]);

  if (ended) {
    const title = { removed: "You’re no longer in this room", closed: "The host closed the garage", left: isHost ? "Garage closed" : "You left the garage" }[ended];
    return <Scene title={title} app="music"><p className="text-dim">{ended === "removed" ? "The host removed you, or you joined from somewhere else." : "Thanks for the songs."}</p><a className="btn-main" href="/music">Open your own</a></Scene>;
  }
  const song = jam.now?.song, others = state.people.length - 1;
  const line = connected ? { tone: others ? "good" : "off", text: others ? `${state.people.length} listening together` : "Nobody’s here yet. Send the invite." } : { tone: "warn", text: state.status === "waiting" ? "The host is away" : "Connecting…" };
  const warning = connected ? !state.serverOk && "The server can’t be reached. The music carries on, and we keep retrying."
    : state.status === "waiting" ? "The host is away. The song keeps playing, and the queue comes back when they do." : state.attempts > 2 && "Still trying to reach the host. Your network or theirs may be blocking direct connections.";

  return (
    <RoomShell app="music" sheet session={session} state={state} wide={wide} panel={panel} setPanel={setPanel}
      backdrop={<Stage session={session} />} status={<Status {...line} />} warning={warning}
      panels={[{ id: "queue", label: "Up next", icon: "queue", badge: jam.queue.length, content:
        <Queue session={session} state={state} mayRun={mayRun} connected={connected} onPick={() => picker.current.click()} /> }]}
      dockExtras={<>
        {state.faces.cam && <CameraMenu music={music} camera={state.camera} />}
        {mayRun && <LookPanel session={session} state={state} />}</>}
      settings={<>
        {isHost && <Toggle label="Let everyone run the room" note="Play, skip and change the lights" checked={jam.open} onChange={(on) => session.setOpen(on)} />}
        {isHost && <LockToggle session={session} state={state} />}
        <Toggle label="Calm lights" note="Just for you: color without flashing" checked={state.calm} onChange={(on) => music.setCalm(on)} />
        <Toggle label="Lower the music when someone talks" checked={state.dip} onChange={(on) => music.setDip(on)} /></>}
      leave={isHost ? { label: "Close room", question: "Close the garage for everyone?", detail: "The music stops, and the invite link stops working.", run: () => session.closeRoom() }
        : { label: "Leave", question: "Leave the garage?", detail: "You can come back with the same link while the room is open.", run: () => session.leave() }}
      stage={
        <div className="relative flex-1 min-h-0 flex flex-col"
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
          onDrop={(e) => { e.preventDefault(); setDragging(false); if (connected) music.addFiles([...e.dataTransfer.files]); }}>
          <Crew session={session} state={state} youtube={song?.kind === "youtube"} />
          <Reactions list={state.reactions} />
          {song && sound.asleep && <button className="btn-main absolute z-30 left-1/2 top-1/3 -translate-1/2 !h-14 !px-7 text-lg" onClick={() => music.wake()}><Icon name="volume" />Tap to listen</button>}
          <NowPlaying session={session} state={state} mayRun={mayRun} onAdd={() => picker.current.click()} />
          {dragging && <div className="absolute inset-3 z-40 grid place-items-center rounded-2xl bg-black/65 shadow-[inset_0_0_0_3px_#fff] pointer-events-none"><p className="sign text-5xl sm:text-6xl">Drop it in the queue</p></div>}
        </div>}>
      <input ref={picker} type="file" multiple accept={ACCEPT_SONGS} className="hidden" aria-label="Choose songs" onChange={(e) => { music.addFiles([...e.target.files]); e.target.value = ""; }} />
    </RoomShell>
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
  return <div className="absolute inset-0"><canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
    <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 to-transparent" /><div className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black/90 via-black/55 via-45% to-transparent" /></div>;
}

// People with a camera on stand in the middle of the room; everyone else is a name along the top.
function Crew({ session, state, youtube }) {
  const { faces } = state, me = session.seat.id;
  const everyone = state.people.map((p) => (p.id === me ? { ...p, cam: faces.cam, mic: faces.mic, self: true } : p));
  const seen = everyone.filter((p) => p.cam), rest = everyone.filter((p) => !p.cam);
  // As large as the free space allows, whatever the shape of the window.
  const count = seen.length || 1, columns = count <= 2 ? count : count <= 4 ? 2 : 3, rows = Math.ceil(count / columns);
  const width = youtube ? "8.500rem" : `min(${count === 1 ? 30 : 22}rem, ${94 / columns - 1}cqw, calc((100cqh - 4.500rem) / ${rows} * 1.3))`;
  return (
    <div className="flex-1 min-h-0 [container-type:size] flex flex-col items-center justify-center gap-3 px-3 py-1 overflow-hidden">
      <ul aria-label="Listening" className={`flex flex-wrap justify-center gap-2 ${seen.length || youtube ? "" : "mb-auto"}`}>
        {rest.map((p) => <li key={p.id} className={`flex items-center gap-2 rounded-full bg-black/50 pl-1 pr-3.5 h-9 text-sm backdrop-blur transition-shadow ${faces.speaking.includes(p.id) ? "shadow-[0_0_0_2px_var(--accent-color)]" : ""}`}>
          <Initial name={p.name} className="size-7 text-xs" />{p.self ? "You" : p.name}{p.mic && <Icon name="mic" size={14} />}</li>)}
      </ul>
      {youtube && <TubeBox music={session.music} />}
      <div role="group" aria-label="Cameras" style={{ "--tile": width }} className={`flex flex-wrap justify-center gap-2.5 w-full ${seen.length ? "" : "hidden"}`}>
        {seen.map((p) => <Tile key={p.id} person={p} stream={p.self ? faces.self : faces.streams[p.id]?.video} speaking={faces.speaking.includes(p.id)}
          problem={p.self ? null : { blocked: "Can’t connect", connecting: "Connecting…" }[faces.links[p.id] ?? "connecting"]} className="!w-[var(--tile)]" />)}
      </div>
    </div>
  );
}

function TubeBox({ music }) {
  const box = useRef(null);
  useEffect(() => { music.tube.mount(box.current); return () => music.tube.unmount(); }, [music]);
  // YouTube asks for its player to be fully visible and at least 200 pixels high.
  return <div ref={box} className="w-full max-w-[min(48rem,calc((100cqh-4rem)*1.78))] min-w-[min(356px,100%)] aspect-video min-h-[200px] shrink-0 overflow-hidden rounded-[6px] bg-black" />;
}

const Reactions = ({ list }) => (
  <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
    {list.map((r) => <div key={r.id} className="float-up absolute bottom-36 text-center" style={{ left: `${r.x}%` }}><div className="text-5xl">{r.emoji}</div><div className="text-xs bg-black/60 rounded-full px-2 py-0.5">{r.name}</div></div>)}
  </div>);

function CameraMenu({ music, camera }) {
  return (
    <Menu label="Camera look" side="top" align="center" trigger={<Icon name="mask" />} triggerClass="dock-btn data-[state=open]:bg-white/25">
      <p className="px-3 pt-2 pb-1 text-sm text-dim">Your look</p>
      <Options value={camera.look} options={LOOKS} onPick={(look) => music.setCamera({ look })} />
      <p className="px-3 pt-3 pb-1 text-sm text-dim">Behind you{camera.busy ? ", getting ready…" : ""}</p>
      <Options value={camera.backdrop} options={BACKDROPS} onPick={(backdrop) => music.setCamera({ backdrop })} />
    </Menu>
  );
}
