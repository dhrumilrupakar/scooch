"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Glow, Toggle } from "./base";
import { FaceTiles, useFullScreen } from "./Faces";
import { Scene } from "./Places";
import { LockToggle, RoomShell, Status, useLeaveWarning, useWakeLock, useWide } from "./RoomShell";
import { HostStage, ViewerStage, health } from "./Stage";

export default function Room({ session, onEnded }) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const isHost = session.seat.role === "host", { ended } = state;
  const video = useRef(null), full = useFullScreen(), wide = useWide();
  const [panel, setPanel] = useState("chat");

  useEffect(() => { if (ended) onEnded(); }, [ended]); // eslint-disable-line
  useWakeLock(!ended);
  useLeaveWarning(isHost && !ended && Object.values(state.peers).some((p) => p.status === "connected" && p.stats));

  if (ended) {
    const title = { removed: "You’re no longer in this room", closed: "The host closed the room", left: isHost ? "Room closed" : "You left the room" }[ended];
    return <Scene title={title}><p className="text-dim">{ended === "removed" ? "The host removed you, or you joined from somewhere else." : "Thanks for watching."}</p><a className="btn-main" href="/movies">Open a room of your own</a></Scene>;
  }
  const { warning, ...line } = health(state, isHost);
  const talking = !isHost && state.status !== "connected" && (state.faces.cam || state.faces.mic);
  const Stage = isHost ? HostStage : ViewerStage;
  return (
    <RoomShell app="movies" session={session} state={state} full={full} wide={wide} panel={panel} setPanel={setPanel} panels={[]}
      backdrop={<div className={`absolute inset-0 ${full ? "hidden" : ""}`}><Glow video={video} strength={0.32} /></div>}
      status={<Status {...line} />}
      warning={talking ? "You’re not connected to the room yet, so nobody can see or hear you." : !state.serverOk ? "The server can’t be reached. The film carries on, and we keep retrying." : warning}
      stage={<Stage video={video} session={session} state={state} full={full} grow={!panel} />}
      // One set of tiles that only ever changes position: rebuilding a live video makes it blink or go blank.
      above={<FaceTiles session={session} state={state} place={full ? "corner" : !panel ? "below-header" : "sidebar"} />}
      settings={isHost && <><Toggle label="Viewers can play, pause and skip" checked={state.viewersControl} onChange={(on) => session.setViewersControl(on)} /><LockToggle session={session} state={state} /></>}
      leave={isHost ? { label: "Close room", question: "Close the room for everyone?", detail: "The film stops, and the invite link stops working.", run: () => session.closeRoom() }
        : { label: "Leave", question: "Leave the room?", detail: "You can come back with the same link while the room is open.", run: () => session.leave() }} />
  );
}
