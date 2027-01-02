"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Confirm, Icon, Initial } from "./base";

export function People({ session, state, isHost }) {
  const [removing, setRemoving] = useState(null);
  return <>
    <ul className="flex-1 min-h-0 overflow-y-auto px-2 pb-4">
      {state.people.map((p) => {
        const peer = state.peers?.[p.id], stats = peer?.stats, me = p.id === session.seat.id;
        const connected = p.role === "host" || (isHost ? peer?.status === "connected" : p.status === "connected");
        const speaking = state.faces.speaking.includes(p.id);
        return (
          <li key={p.id} className="flex items-center gap-3 rounded-[16px] px-2 py-2">
            <Initial name={p.name} className={`size-10 transition-shadow ${speaking ? "shadow-[0_0_0_2px_var(--accent-color)]" : ""}`} />
            <div className="flex-1 min-w-0">
              <p className="truncate font-medium">{p.name}{me && <span className="font-normal text-dim"> (you)</span>}</p>
              <p className="text-sm text-dim tabular-nums truncate">{p.role === "host" ? "Host" : peer?.stuck ? "Can’t connect from their network" : !connected ? "Connecting…"
                : isHost && stats?.height ? `${stats.height}p at ${(stats.kbps / 1000).toFixed(1)} Mbps${stats.relay ? ", through relay" : ""}` : session.seat.kind === "music" ? "Listening" : "Watching"}</p>
            </div>
            {isHost && p.role !== "host" && <button className="btn-quiet !h-10 !px-3 text-sm" aria-label={`Remove ${p.name}`} onClick={() => setRemoving(p)}>Remove</button>}
          </li>);
      })}
    </ul>
    <Confirm open={Boolean(removing)} onOpenChange={(open) => !open && setRemoving(null)} title={`Remove ${removing?.name}?`} action="Remove"
      onConfirm={() => session.kick(removing.id).then(() => toast(`${removing.name} was removed`))}>They can come back with the link unless you lock the room.</Confirm>
  </>;
}

export function Chat({ session, state, isHost, connected }) {
  const list = useRef(null), stick = useRef(true);
  const [text, setText] = useState("");
  useEffect(() => { if (stick.current) list.current.scrollTop = list.current.scrollHeight; }, [state.chat]);
  const send = (e) => { e.preventDefault(); if (text.trim() && connected) { stick.current = true; session.sendChat(text); setText(""); } };
  return <>
    <div ref={list} role="log" aria-label="Chat" tabIndex={0} className="flex-1 min-h-0 overflow-y-auto px-5 pb-4 space-y-3"
      onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
      {!state.chat.length && <p className="text-dim text-pretty">Say hello. Messages disappear when the room closes.</p>}
      {state.chat.map((m, i) => {
        if (m.system) return <p key={m.id} className="msg text-sm text-dim">{m.text}</p>;
        const before = state.chat[i - 1];
        const grouped = before && !before.system && before.from === m.from && m.at - before.at < 120_000;
        return (
          <div key={m.id} className={`msg group flex gap-2 ${grouped ? "!-mt-2" : ""}`}>
            <div className="flex-1 min-w-0">
              {!grouped && <p className="text-sm mb-0.5"><span className={`font-semibold ${m.from === session.seat.id ? "text-accent" : ""}`}>{m.name}</span>{" "}
                <time className="text-dim text-xs ml-1">{new Date(m.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></p>}
              <p className="break-words whitespace-pre-wrap leading-snug text-white/90">{m.text}</p>
            </div>
            {isHost && <button className="size-6 grid place-items-center rounded text-dim hover:text-ink opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100"
              aria-label={`Delete message from ${m.name}`} onClick={() => session.deleteChat(m.id)}><Icon name="close" size={14} /></button>}
          </div>
        );
      })}
    </div>
    <div className="shrink-0 px-3 pb-3">
      <form onSubmit={send} className="relative">
        <input className="field !rounded-full !pr-12" aria-label="Message" placeholder={connected ? "Say something" : "Chat returns when you're connected"} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
        <button className="icon-btn absolute right-0.5 top-0.5 disabled:opacity-30" aria-label="Send" disabled={!connected || !text.trim()}><Icon name="send" size={20} /></button>
      </form>
    </div>
  </>;
}
