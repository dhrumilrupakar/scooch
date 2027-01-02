"use client";
import { useEffect, useRef, useState } from "react";
import { REACTIONS } from "@/lib/session";
import { Icon } from "./ui";

export function Sidebar({ session, state, isHost }) {
  const connected = isHost || state.status === "connected";
  return (
    <aside className="flex-1 min-h-0 w-full lg:w-[340px] flex flex-col bg-bg/65">
      <People session={session} state={state} isHost={isHost} />
      <Chat session={session} state={state} isHost={isHost} connected={connected} />
    </aside>
  );
}

export function People({ session, state, isHost }) {
  const [error, setError] = useState("");
  const names = state.people.map((p) => p.name);
  return (
    <details className="group shrink-0 border-b border-white/8">
      <summary className="flex items-center gap-3 px-4 h-12 text-sm hover:bg-white/5 transition-colors duration-200">
        <span className="font-semibold">{names.length} here</span>
        <span className="flex-1 min-w-0 truncate text-dim group-open:invisible">{names.join(", ")}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="text-dim transition-transform duration-200 group-open:rotate-180"><path d="m2.500 4.500 3.500 3.500 3.500-3.500" fill="none" stroke="currentColor" strokeWidth="1.600" /></svg>
      </summary>
      <ul className="max-h-56 overflow-y-auto px-4 pb-4 pt-1 space-y-3">
        {error && <li role="alert" className="text-sm text-bad">{error}</li>}
        {state.people.map((p) => {
          const peer = state.peers?.[p.id], stats = peer?.stats;
          const connected = p.role === "host" || (isHost ? peer?.status === "connected" : p.status === "connected");
          return (
            <li key={p.id} className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="truncate">{p.name}{p.id === session.seat.id && <span className="text-dim"> (you)</span>}</p>
                <p className="text-sm text-dim tabular-nums">{p.role === "host" ? "Host" : !connected ? "Connecting…"
                  : isHost && stats?.height ? `${stats.height}p at ${(stats.kbps / 1000).toFixed(1)} Mbps${stats.relay ? ", through relay" : ""}` : session.seat.kind === "music" ? "Listening" : "Watching"}</p>
              </div>
              {isHost && p.role !== "host" && <button className="btn-quiet !h-8 !px-3 text-sm" aria-label={`Remove ${p.name}`}
                onClick={() => { setError(""); session.kick(p.id).catch((e) => setError(e.message)); }}>Remove</button>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

export function Chat({ session, state, isHost, connected }) {
  const list = useRef(null), stick = useRef(true);
  const [text, setText] = useState("");
  useEffect(() => { if (stick.current) list.current.scrollTop = list.current.scrollHeight; }, [state.chat]);
  const send = (e) => { e.preventDefault(); if (text.trim() && connected) { stick.current = true; session.sendChat(text); setText(""); } };
  return <>
    <div ref={list} role="log" aria-label="Chat" tabIndex={0} className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3"
      onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
      {state.chat.map((m, i) => {
        if (m.system) return <p key={m.id} className="msg text-sm text-dim">{m.text}</p>;
        const before = state.chat[i - 1];
        const grouped = before && !before.system && before.from === m.from && m.at - before.at < 120_000;
        return (
          <div key={m.id} className={`msg group flex gap-2 ${grouped ? "!-mt-2" : ""}`}>
            <div className="flex-1 min-w-0">
              {!grouped && <p className="text-sm mb-0.5"><span className={`font-semibold ${m.from === session.seat.id ? "text-[#a5b4fc]" : ""}`}>{m.name}</span>{" "}
                <time className="text-dim text-xs ml-1">{new Date(m.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></p>}
              <p className="break-words whitespace-pre-wrap leading-snug text-white/90">{m.text}</p>
            </div>
            {isHost && <button className="size-6 grid place-items-center rounded text-dim hover:text-ink opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100"
              aria-label={`Delete message from ${m.name}`} onClick={() => session.deleteChat(m.id)}><Icon name="close" size={14} /></button>}
          </div>
        );
      })}
    </div>
    <div className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-1.5">
      <div className="flex justify-between">{REACTIONS.map((e) => <button key={e} disabled={!connected} onClick={() => session.react(e)} aria-label={`React ${e}`}
        className="size-10 text-xl rounded-md transition duration-200 hover:bg-white/10 hover:scale-110 active:scale-90 disabled:opacity-40">{e}</button>)}</div>
      <form onSubmit={send} className="relative">
        <input className="field !pr-12" aria-label="Message" placeholder={connected ? "Say something" : "Chat returns when you're connected"} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
        <button className="icon-btn absolute right-0.5 top-0.5 disabled:opacity-30" aria-label="Send" disabled={!connected || !text.trim()}><Icon name="send" size={20} /></button>
      </form>
    </div>
  </>;
}
