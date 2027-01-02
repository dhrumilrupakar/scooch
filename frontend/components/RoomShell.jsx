"use client";
import NumberFlow from "@number-flow/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { REACTIONS } from "@/lib/session";
import { Confirm, Hint, Icon, Initial, Menu, Toggle } from "./base";
import { FaceButtons, Voices } from "./Faces";
import { Notices } from "./Providers";
import { Chat, People } from "./Sidebar";

export function useWide() {
  const [wide, setWide] = useState(null); // null until the browser tells us
  useEffect(() => {
    const query = matchMedia("(min-width: 56rem)"), sync = () => setWide(query.matches);
    sync(); query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return wide;
}

// The same room for both apps: name and invite on top, the stage in the middle, hands on the dock below,
// and one panel at a time beside it. Only the stage and a few extras differ.
export function RoomShell({ app, session, state, full, wide, backdrop, status, warning, stage, panels, panel, setPanel, above, dockExtras, settings, leave, sheet, children }) {
  const isHost = session.seat.role === "host", connected = isHost || state.status === "connected";
  const [leaving, setLeaving] = useState(false), [seen, setSeen] = useState(0);
  const talk = state.chat.filter((m) => !m.system).length;
  useEffect(() => { if (panel === "chat") setSeen(talk); }, [panel, talk]);
  useToasts(session, state, panel, setPanel);
  const all = [...panels,
    { id: "chat", label: "Chat", icon: "chat", badge: panel === "chat" ? 0 : Math.max(0, talk - seen), fresh: true, content: <Chat session={session} state={state} isHost={isHost} connected={connected} /> },
    { id: "people", label: "People", icon: "people", badge: state.people.length, content: <People session={session} state={state} isHost={isHost} /> }];
  const current = all.find((p) => p.id === panel), shown = useRef(all[0].id);
  if (current) shown.current = current.id; // what was open stays in place while it slides away
  const last = all.find((p) => p.id === shown.current);
  const pick = (id) => setPanel(panel === id ? null : id);

  return (
    <div id="room" data-app={app} className={`relative h-dvh flex flex-col overflow-clip ${full ? "!bg-black" : ""}`}>
      {backdrop}
      <header className={`relative z-40 h-16 [@media(max-height:30rem)]:h-12 shrink-0 items-center gap-2 pl-4 sm:pl-5 pr-3 ${full ? "hidden" : "flex"}`}>
        <div className="flex-1 min-w-0">
          <h1 className={app === "music" ? "sign !font-medium text-[1.4rem] !leading-6 truncate" : "text-base leading-5 font-semibold truncate"}>{state.room?.name}</h1>
          {status}
        </div>
        <button className="hidden sm:flex -space-x-2 rounded-full p-1 transition hover:bg-white/10" aria-label={`${state.people.length} here, show people`} onClick={() => pick("people")}>
          {state.people.slice(0, 4).map((p) => <Initial key={p.id} name={p.name} className="size-8 text-xs bg-raised shadow-[0_0_0_2px_var(--bg)]" />)}
          {state.people.length > 4 && <span className="grid place-items-center size-8 rounded-full bg-raised text-xs shadow-[0_0_0_2px_var(--bg)]">+{state.people.length - 4}</span>}</button>
        <button className="icon-btn sm:hidden" aria-label="Show people" onClick={() => pick("people")}><Icon name="people" /></button>
        <Invite code={session.seat.code} />
        <Menu label="Room settings" side="bottom" trigger={<Icon name="gear" />} className="w-80 p-4 space-y-4">{settings}
          <p className="text-sm text-dim">Room code <span className="text-ink font-semibold tracking-wider select-all">{session.seat.code}</span></p></Menu>
      </header>

      <Voices session={session} state={state} />
      {warning && !full && <p role="status" className="relative z-30 shrink-0 mx-3 mb-2 glass-deep rounded-[18px] px-4.5 py-2.5 text-sm text-warn text-pretty">{warning}</p>}

      <div className="relative flex-1 min-h-0 flex flex-col lg:flex-row">
        <main className={`relative z-10 min-w-0 min-h-0 flex flex-col ${full || sheet || !panel ? "flex-1" : "lg:flex-1"}`}>{stage}</main>
        <aside inert={full || !panel} aria-label={last.label} className={`min-h-0 flex flex-col overflow-hidden ease-out duration-300 ${full ? "size-0 flex-none"
          : `lg:flex-none lg:transition-[width] ${panel ? "lg:w-[364px]" : "lg:w-0"} ${sheet
            ? `max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:h-[72%] max-lg:transition-[transform,visibility] max-lg:rounded-t-[22px] ${panel ? "" : "max-lg:translate-y-full max-lg:invisible"}`
            : panel ? "max-lg:flex-1" : "max-lg:h-0"}`}`}>
          {above}
          <div className={`flex-1 min-h-0 w-full lg:w-[352px] lg:mr-3 flex flex-col overflow-hidden ${sheet ? "max-lg:rounded-t-[22px]" : ""} glass-deep lg:rounded-[20px]`}>
            <div className="shrink-0 flex items-center h-14 pl-5 pr-2">
              <h2 className={app === "music" ? "sign !font-medium text-2xl flex-1" : "text-lg font-medium flex-1"}>{last.label}</h2>
              <button className="icon-btn" aria-label={`Close ${last.label.toLowerCase()}`} onClick={() => setPanel(null)}><Icon name="close" size={18} /></button>
            </div>
            {last.content}
          </div>
        </aside>
      </div>

      <footer className={`relative z-40 shrink-0 items-center justify-center gap-1.5 sm:gap-3 px-1.5 lg:px-4 pt-3 [@media(max-height:30rem)]:pt-0 pb-[max(0.625rem,env(safe-area-inset-bottom))] ${full ? "hidden" : "flex"}`}>
        <div className="hidden lg:block flex-1" />
        <div className="dock glass-deep">
        <FaceButtons session={session} faces={state.faces} dock />
        {dockExtras}
        <Menu label="React" side="top" align="center" triggerClass="dock-btn data-[state=open]:bg-white/20" trigger={<Icon name="smile" />} className="w-auto rounded-full p-1">
          <div className="flex">{REACTIONS.map((e) => <button key={e} disabled={!connected} onClick={() => session.react(e)} aria-label={`React ${e}`}
            className="size-11 text-2xl rounded-full transition duration-200 hover:bg-white/12 hover:scale-110 active:scale-90 disabled:opacity-40">{e}</button>)}</div>
        </Menu>
        <Hint text={leave.label}><button className="dock-btn !text-[#f0948c] hover:!bg-[#b5433b] hover:!text-white" aria-label={leave.label} onClick={() => setLeaving(true)}><Icon name="exit" /></button></Hint>
        </div>
        <div className="flex flex-1 justify-end max-lg:flex-none"><div className="dock glass-deep">
          {all.map((p) => (
            <Hint key={p.id} text={p.label}><button className={`dock-btn ${p.id === "people" ? "max-sm:hidden" : ""}`} aria-pressed={panel === p.id} aria-label={p.label} onClick={() => pick(p.id)}><Icon name={p.icon} />
              {p.badge > 0 && <span className={`absolute -right-0.5 -top-0.5 grid min-w-5 h-5 place-items-center rounded-full px-1 text-[11px] font-semibold tabular-nums ${p.fresh ? "bg-ink text-bg" : "bg-raised text-ink"}`}><NumberFlow value={p.badge} /></span>}</button></Hint>))}
        </div></div>
      </footer>

      {children}
      <Notices offset={64} mobileOffset={{ top: 64 }} />
      <Confirm open={leaving} onOpenChange={setLeaving} title={leave.question} action={leave.label} cancel="Stay" onConfirm={leave.run}>{leave.detail}</Confirm>
    </div>
  );
}

// Short-lived news pops up; anything that stays true is shown in the room itself.
function useToasts(session, state, panel, setPanel) {
  const since = useRef(Date.now()), told = useRef(new Set());
  useEffect(() => {
    for (const m of state.chat.slice(-5)) {
      if (m.at < since.current || told.current.has(m.id)) continue;
      told.current.add(m.id);
      if (panel === "chat" || m.from === session.seat.id) continue;
      if (m.system) toast(m.text);
      else toast(m.name, { description: m.text, action: { label: "Reply", onClick: () => setPanel("chat") } });
    }
  }, [state.chat, panel, session, setPanel]);
  const word = state.word;
  useEffect(() => { if (word) toast(word.text, { id: word.id, description: "From the people who run the site", duration: 30_000 }); }, [word]);
  const problem = state.faces.error || state.notice;
  useEffect(() => {
    if (!problem) return;
    toast.error(problem, { id: problem, duration: 9000 });
    session.faces.set({ error: null });
    if (state.notice) session.set({ notice: null });
  }, [problem]); // eslint-disable-line
}

export function Invite({ code }) {
  async function share() {
    const url = location.href;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { return await navigator.share({ url }); } catch (e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(url); toast.success("Invite link copied", { description: `Paste it to your friends, or give them the code ${code}.` }); }
    catch { toast("Copy this link", { description: url, duration: 20000 }); }
  }
  return <button onClick={share} className="btn-main !h-10 !px-4.5 text-sm"><Icon name="link" size={18} />Invite</button>;
}

export function LockToggle({ session, state }) {
  const lock = (locked) => session.setLocked(locked).catch((e) => toast.error(e.message));
  return <Toggle label="Lock the room" note="No one new can join" checked={Boolean(state.room?.locked)} onChange={lock} />;
}

// The line under the room's name. Press it for the details.
export function Status({ tone = "good", text, details = [] }) {
  const line = <><span className={{ good: "text-good", warn: "text-warn", bad: "text-bad", off: "text-dim" }[tone]} aria-hidden="true">● </span>{text}</>;
  if (!details.length) return <p className="text-xs text-dim truncate" role="status">{line}</p>;
  return <Menu label="Connection details" side="bottom" align="start" trigger={line} triggerClass="block max-w-full truncate rounded text-left text-xs text-dim hover:text-ink transition-colors" className="w-auto min-w-52 p-4">
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm tabular-nums">{details.map(([k, v]) => <div key={k} className="contents"><dt className="text-dim">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl></Menu>;
}

// Keeps screens awake, and asks again after the tab was hidden.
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
export function useLeaveWarning(on) {
  useEffect(() => {
    if (!on) return;
    const warn = (e) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [on]);
}
