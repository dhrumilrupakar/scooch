"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { HostStage, ViewerStage } from "./Stage";
import { Sidebar } from "./Sidebar";
import { Centered, Glow, Icon, Menu } from "./ui";

export default function Room({ session, onEnded }) {
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const isHost = session.seat.role === "host";
  const { ended } = state;
  const video = useRef(null);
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
    <div className="relative h-dvh flex flex-col overflow-hidden">
      <div className="absolute inset-0"><Glow video={video} strength={0.5} /></div>
      <header className="relative z-40 h-14 shrink-0 flex items-center gap-1 pl-4 pr-2">
        <h1 className="truncate font-semibold flex-1 min-w-0">{state.room?.name}</h1>
        {!state.serverOk && <span role="status" className="text-sm text-warn hidden md:block mr-3">Server unreachable, retrying</span>}
        <Invite />
        {isHost && <SettingsMenu session={session} state={state} />}
        <button className="icon-btn hidden lg:grid" onClick={() => setChat(!chat)} aria-pressed={chat} aria-label={chat ? "Hide chat" : "Show chat"} title={chat ? "Hide chat" : "Show chat"}><Icon name="chat" /></button>
        {isHost
          ? <ConfirmButton label="Close room" question="Close the room for everyone?" onConfirm={() => session.closeRoom()} />
          : <ConfirmButton label="Leave" question="Leave the room?" onConfirm={() => session.leave()} />}
      </header>
      <div className="relative flex-1 min-h-0 flex flex-col lg:flex-row">
        <main className="min-w-0 lg:flex-1 min-h-0 flex flex-col">{isHost ? <HostStage video={video} session={session} state={state} /> : <ViewerStage video={video} session={session} state={state} />}</main>
        <div className={`flex-1 min-h-0 flex flex-col lg:flex-none overflow-hidden transition-[width] duration-300 ease-out ${chat ? "lg:w-[340px]" : "lg:w-0"}`} inert={wide && !chat}>
          <Sidebar session={session} state={state} isHost={isHost} />
        </div>
      </div>
    </div>
  );
}

function Invite() {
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
const Check = ({ label, note, ...props }) => (
  <label className="flex items-center gap-4 cursor-pointer">
    <span className="text-sm flex-1">{label}{note && <span className="block text-dim">{note}</span>}</span>
    <input type="checkbox" role="switch" className="peer sr-only" {...props} />
    <span aria-hidden="true" className="relative w-10 h-6 rounded-full bg-white/18 transition-colors duration-200 peer-checked:bg-accent peer-focus-visible:outline-2 after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-white after:transition-transform after:duration-200 peer-checked:after:translate-x-4" />
  </label>
);

function ConfirmButton({ label, question, onConfirm }) {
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
function useWakeLock(on) {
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
