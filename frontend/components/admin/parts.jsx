"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { ErrorText } from "../base";

export const APPS = { movie: "Scooch", music: "OpenGarage" };
export const post = (path, body) => api(`/admin/${path}`, { method: "POST", body: body ?? {} });
export const SMALL = "btn-quiet !h-10 !px-4 text-sm";

export function useLoad(path, every) {
  const [data, setData] = useState(null), [error, setError] = useState(""), latest = useRef(0);
  const load = useCallback(() => {
    const turn = ++latest.current, last = (fn) => (value) => turn === latest.current && fn(value); // a slow answer must not replace a newer one
    return api(`/admin/${path}`).then(last((d) => { setData(d); setError(""); }), last((e) => setError(e.status === 404 ? "Your admin access has timed out. Reload the page to sign in again." : e.message)));
  }, [path]);
  useEffect(() => {
    load();
    if (!every) return;
    const timer = setInterval(() => { if (!document.hidden) load(); }, every);
    return () => clearInterval(timer);
  }, [load, every]);
  return { data, error, load };
}

export const Pane = ({ title, note, actions, className = "", children }) => (
  <section className={`glass min-w-0 rounded-[20px] p-5 sm:p-6 ${className}`}>
    {title && <div className="flex flex-wrap items-start gap-x-4 gap-y-2"><div className="min-w-0 flex-1 basis-40"><h2 className="text-lg font-medium !tracking-normal" style={{ fontStretch: "100%" }}>{title}</h2>{note && <p className="text-sm text-dim text-pretty max-w-[70ch]">{note}</p>}</div>{actions}</div>}
    {children}
  </section>);

// One choice out of a few, side by side.
export const Pick = ({ label, value, options, onPick }) => (
  <div role="group" aria-label={label} className="glass-deep flex max-w-full overflow-x-auto rounded-full p-1">{options.map(([id, text]) => (
    <button key={id} aria-pressed={value === id} onClick={() => onPick(id)} className={`rounded-full px-3.5 h-10 text-sm font-medium whitespace-nowrap transition-colors ${value === id ? "bg-white/18" : "text-dim hover:text-ink"}`}>{text}</button>))}</div>);

export const Select = ({ label, value, options, onChange, className = "" }) => (
  <select aria-label={label} className={`field !w-auto !rounded-full !h-10 !text-sm [&>option]:bg-[#141a1c] ${className}`} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>);

export const Sheet = ({ open, onClose, title, note, children }) => (
  <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
    <DialogContent className="glass-deep !bg-[#0b1012f2] max-h-[86dvh] sm:max-w-xl overflow-y-auto rounded-[24px] p-6 sm:p-7 block">
      <DialogTitle className="pr-12 text-2xl font-normal break-words">{title}</DialogTitle>
      <DialogDescription className={note ? "mt-1 text-dim break-words" : "sr-only"}>{note || title}</DialogDescription>
      {children}
    </DialogContent>
  </Dialog>);

// A few words to the people in one room, or in all of them.
export function Write({ open, onClose, title, note, send }) {
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submit = async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await send(text); setText(""); onClose(); } catch (err) { setError(err.message); } setBusy(false); };
  return <Sheet open={open} onClose={onClose} title={title} note={note}>
    <form onSubmit={submit} className="mt-5 space-y-4">
      <input className="field" aria-label="Message" placeholder="The site restarts in ten minutes" required maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
      <ErrorText>{error}</ErrorText>
      <button className="btn-main" disabled={busy || !text.trim()}>{busy ? "Sending…" : "Send message"}</button>
    </form></Sheet>;
}
