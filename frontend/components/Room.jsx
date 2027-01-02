"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FaceButtons, FaceTiles, Voices, useFullScreen } from "./Faces";
import { HostStage, ViewerStage } from "./Stage";
import { Sidebar } from "./Sidebar";
import { Centered, Glow, Icon, Menu } from "./ui";

export default function Room({ session, onEnded }) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const isHost = session.seat.role === "host";
  const { ended } = state;
  const video = useRef(null);
  const full = useFullScreen();
  const [chat, setChat] = useState(true);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = matchMedia("(min-width: 64rem)"), sync = () => setWide(query.matches);
    sync(); query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => { if (ended) onEnded(); }, [ended]); // eslint-disable-line
  useWakeLock(!ended);
  const watching = isHost && Object.values(state.peers).some((p) => p.status === "connected" && p.stats);
  useEffect(() => {
    if (!watching || ended) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [watching, ended]);

  if (ended) {
    const title = { removed: "You're no longer in this room", closed: "The host closed the room", left: isHost ? "Room closed" : "You left the room" }[ended];
    return <Centered title={title}><a className="btn-main" href="/">Back to start</a></Centered>;
  }

  return (
    <div id="room" className={`relative h-dvh flex flex-col overflow-clip ${full ? "bg-black" : ""}`}>
      <div className={`absolute inset-0 ${full ? "hidden" : ""}`}><Glow video={video} strength={0.5} /></div>
      <header className={`relative z-40 h-14 shrink-0 items-center gap-1 pl-4 pr-2 ${full ? "hidden" : "flex"}`}>
        <h1 className="truncate font-semibold flex-1 min-w-0">{state.room?.name}</h1>
        {!state.serverOk && <span role="status" className="text-sm text-warn hidden md:block mr-3">Server unreachable, retrying</span>}
        <FaceButtons session={session} faces={state.faces} />
        <Invite />
        {isHost && <SettingsMenu session={session} state={state} />}
        <button className="icon-btn hidden lg:grid" onClick={() => setChat(!chat)} aria-pressed={chat} aria-label={chat ? "Hide chat" : "Show chat"} title={chat ? "Hide chat" : "Show chat"}><Icon name="chat" /></button>
        {isHost
          ? <ConfirmButton label="Close room" question="Close the room for everyone?" onConfirm={() => session.closeRoom()} />
          : <ConfirmButton label="Leave" question="Leave the room?" onConfirm={() => session.leave()} />}
      </header>
      {!isHost && state.status !== "connected" && (state.faces.cam || state.faces.mic) && (
        <p role="status" className="relative z-30 bg-raised px-4 py-2.5 text-sm text-warn">You’re not connected to the room yet, so nobody can see or hear you.</p>)}
      <Voices session={session} state={state} />
      {state.faces.error && <div role="alert" className="relative z-30 flex items-center gap-3 bg-raised px-4 py-2 text-sm"><p className="flex-1">{state.faces.error}</p>
        <button className="icon-btn !size-8" aria-label="Dismiss" onClick={() => session.faces.set({ error: null })}><Icon name="close" size={16} /></button></div>}
      <div className="relative flex-1 min-h-0 flex flex-col lg:flex-row">
        <main className={`min-w-0 lg:flex-1 min-h-0 flex flex-col ${full ? "flex-1" : ""}`}>{isHost ? <HostStage video={video} session={session} state={state} full={full} /> : <ViewerStage video={video} session={session} state={state} full={full} />}</main>
        <div className={`min-h-0 flex flex-col lg:flex-none overflow-hidden ease-out ${full ? "size-0 flex-none" : `flex-1 transition-[width] duration-300 ${chat ? "lg:w-[340px]" : "lg:w-0"}`}`} inert={full || (wide && !chat)}>
          {/* One set of tiles that only ever changes position: rebuilding a live video makes it blink or go blank. */}
          <FaceTiles session={session} state={state} place={full ? "corner" : wide && !chat ? "below-header" : "sidebar"} />
          <Sidebar session={session} state={state} isHost={isHost} />
        </div>
      </div>
    </div>
  );
}

export function Invite() {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = location.href;
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { window.prompt("Copy this link:", url); }
  }
  return <button onClick={share} className="btn-main !h-9 !px-3.5 text-sm mr-1 min-w-24"><span aria-live="polite">{copied ? "Link copied" : "Copy invite"}</span></button>;
}

function SettingsMenu({ session, state }) {
  const [error, setError] = useState("");
  const lock = async (e) => { setError(""); try { await session.setLocked(e.target.checked); } catch (err) { setError(err.message); } };
  return (
    <Menu label="Room settings" trigger={<Icon name="gear" />} className="right-0 top-12 w-80 !p-4 space-y-4">
      <Check label="Viewers can play, pause and skip" checked={state.viewersControl} onChange={(e) => session.setViewersControl(e.target.checked)} />
      <Check label="Lock the room" note="No one new can join" checked={Boolean(state.room?.locked)} onChange={lock} />
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <p className="text-sm text-dim">Room code <span className="text-ink font-semibold tracking-wider select-all">{session.seat.code}</span></p>
    </Menu>
  );
}
export const Check = ({ label, note, ...props }) => (
  <label className="flex items-center gap-4 cursor-pointer">
    <span className="text-sm flex-1">{label}{note && <span className="block text-dim">{note}</span>}</span>
    <input type="checkbox" role="switch" className="peer sr-only" {...props} />
    <span aria-hidden="true" className="relative w-10 h-6 rounded-full bg-white/18 transition-colors duration-200 peer-checked:bg-accent peer-focus-visible:outline-2 after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-white after:transition-transform after:duration-200 peer-checked:after:translate-x-4" />
  </label>
);

export function ConfirmButton({ label, question, onConfirm }) {
  const ref = useRef(null);
  const [error, setError] = useState("");
  return <>
    <button className="icon-btn" aria-label={label} title={label} onClick={() => ref.current.showModal()}><Icon name="exit" /></button>
    <dialog ref={ref} className="m-auto rounded-lg bg-raised text-ink p-6 w-[min(90vw,340px)] backdrop:bg-black/60">
      <p className="wide text-lg font-semibold mb-5">{question}</p>
      {error && <p role="alert" className="text-sm text-bad mb-4">{error}</p>}
      <div className="flex justify-end gap-2">
        <button className="btn-quiet" onClick={() => ref.current.close()}>Stay</button>
        <button className="btn-main" onClick={() => Promise.resolve(onConfirm()).catch((e) => setError(e.message))}>{label}</button>
      </div>
    </dialog>
  </>;
}

// Keeps screens awake during the film, and asks again after the tab was hidden.
export function useWakeLock(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock, done = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try { lock = await navigator.wakeLock.request("screen"); if (done) lock.release(); } catch {}
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => { done = true; lock?.release(); document.removeEventListener("visibilitychange", acquire); };
  }, [on]);
}
