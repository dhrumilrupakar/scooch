"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { takeOver } from "@/lib/handoff";
import { BACKDROPS, LOOKS } from "@/lib/music/camera";
import { Lights } from "@/lib/music/lights";
import { ACCEPT_SONGS } from "@/lib/music/rules";
import { Icon, Menu, Options, Toggle } from "./base";
import { LookPanel } from "./JamLook";
import { NowPlaying } from "./JamPlayer";
import { Queue } from "./JamQueue";
import { Crew, LayoutMenu, useStage } from "./JamStage";
import { Scene } from "./Places";
import { LockToggle, RoomShell, Status, useLeaveWarning, useWakeLock, useWide } from "./RoomShell";

export default function JamRoom({ session, onEnded }) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const { music } = session, { jam, ended, sound } = state, song = jam.now?.song;
  const isHost = session.seat.role === "host", mayRun = isHost || jam.open;
  const connected = isHost || state.status === "connected", wide = useWide();
  const [panel, setPanel] = useState(null), [dragging, setDragging] = useState(false);
  const picker = useRef(null), stage = useStage(), cameras = state.faces.cam || state.people.some((p) => p.cam && p.id !== session.seat.id), video = song?.kind === "youtube";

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
  const others = state.people.length - 1;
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
        {isHost && <Toggle label="Let everyone run the room" note="Play, skip, shuffle and change the lights" checked={jam.open} onChange={(on) => session.setOpen(on)} />}
        {isHost && <LockToggle session={session} state={state} />}
        <Toggle label="Calm lights" note="Just for you: color without flashing" checked={state.calm} onChange={(on) => music.setCalm(on)} />
        <Toggle label="Lower the music when someone talks" note="Just for you. Your own voice counts too" checked={state.dip} onChange={(on) => music.setDip(on)} /></>}
      leave={isHost ? { label: "Close room", question: "Close the garage for everyone?", detail: "The music stops, and the invite link stops working.", run: () => session.closeRoom() }
        : { label: "Leave", question: "Leave the garage?", detail: "You can come back with the same link while the room is open.", run: () => session.leave() }}
      stage={
        <div className="relative flex-1 min-h-0 flex flex-col"
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
          onDrop={(e) => { e.preventDefault(); setDragging(false); if (connected) music.addFiles([...e.dataTransfer.files]); }}>
          <Crew session={session} state={state} song={song} stage={stage} />
          <Reactions list={state.reactions} />
          {song && sound.asleep && <button className="btn-main absolute z-30 left-1/2 top-1/3 -translate-1/2 !h-14 !px-7 text-lg" onClick={() => music.wake()}><Icon name="volume" />Tap to listen</button>}
          <NowPlaying session={session} state={state} mayRun={mayRun} onAdd={() => picker.current.click()} compact={video || cameras} tools={(video || cameras) && <LayoutMenu stage={stage} video={video} cameras={cameras} />} />
          {dragging && <div className="absolute inset-4 z-40 grid place-items-center rounded-[32px] glass-deep pointer-events-none"><p className="display text-4xl sm:text-6xl">Let it go here</p></div>}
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
    <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 to-transparent" /><div className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black/80 via-black/40 via-45% to-transparent" /></div>;
}

const Reactions = ({ list }) => (
  <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
    {list.map((r) => <div key={r.id} className="float-up absolute bottom-36 text-center" style={{ left: `${r.x}%` }}><div className="text-5xl">{r.emoji}</div><div className="text-xs bg-black/60 rounded-full px-2 py-0.5">{r.name}</div></div>)}
  </div>);

function CameraMenu({ music, camera }) {
  return (
    <Menu label="Camera look" side="top" align="center" trigger={<Icon name="mask" />} triggerClass="dock-btn data-[state=open]:bg-white/20">
      <p className="px-3 pt-2 pb-1 text-sm text-dim">Your look</p>
      <Options value={camera.look} options={LOOKS} onPick={(look) => music.setCamera({ look })} />
      <p className="px-3 pt-3 pb-1 text-sm text-dim">Behind you{camera.busy ? ", getting ready…" : ""}</p>
      <Options value={camera.backdrop} options={BACKDROPS} onPick={(backdrop) => music.setCamera({ backdrop })} />
    </Menu>
  );
}
