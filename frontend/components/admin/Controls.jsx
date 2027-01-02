"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ErrorText, Spinner, Toggle } from "../base";
import { Pane, Select, post, useLoad } from "./parts";

const Line = ({ label, note, children }) => <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p className="min-w-48 flex-1 text-sm">{label}{note && <span className="block text-dim text-pretty">{note}</span>}</p>{children}</div>;
const List = ({ label, note, value, onChange }) => <label className="block text-sm"><span className="block font-medium">{label}</span><span className="mb-2 block text-dim text-pretty">{note}</span>
  <textarea className="field !h-28 py-2.5 !text-sm" spellCheck={false} placeholder={"friend@gmail.com\nschool.ca"} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
const numbers = (from, to, word) => Array.from({ length: to - from + 1 }, (_, i) => [String(from + i), `${from + i} ${word}${from + i === 1 ? "" : "s"}`]);
const local = (t) => { if (!t) return ""; const d = new Date(t * 1000); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const load = (rules) => ({ ...rules, guests: rules.guests.join("\n"), refused: rules.refused.join("\n") });
const entries = (text) => text.split(/[\s,;]+/).filter(Boolean);

export function Controls() {
  const { data, error } = useLoad("overview"), [saved, setSaved] = useState(null), [form, setForm] = useState(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  useEffect(() => { if (data && !form) { setForm(load(data.rules)); setSaved(load(data.rules)); } }, [data]); // eslint-disable-line
  if (!form) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const set = (key) => (value) => setForm({ ...form, [key]: value }), number = (key) => (v) => set(key)(Number(v)), changed = JSON.stringify(form) !== JSON.stringify(saved);
  async function save() {
    setBusy(true); setProblem("");
    const wrong = [...entries(form.guests), ...entries(form.refused)].find((v) => !/^(?:[^@\s]+@|@)?[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v));
    if (wrong) { setProblem(`“${wrong}” is neither an email address nor a domain.`); setBusy(false); return; }
    try { const next = load(await post("site", { ...form, guests: entries(form.guests), refused: entries(form.refused) })); setForm(next); setSaved(next); toast.success("Saved", { description: "Visitors see it from their next page." }); } catch (e) { setProblem(e.message); }
    setBusy(false);
  }
  return <>
    <div className="grid lg:grid-cols-2 gap-3 items-start">
      <Pane title="Apps"><div className="mt-5 space-y-5">
        <Toggle label="Scooch" note="People can open new movie rooms" checked={form.movie} onChange={set("movie")} />
        <Toggle label="OpenGarage" note="People can open new music rooms" checked={form.music} onChange={set("music")} />
        <p className="text-sm text-dim">Rooms that are already open carry on.</p></div></Pane>
      <Pane title="Notice for everyone" note="Shown at the top of the front page and both start pages."><div className="mt-5 space-y-4">
        <input className="field" aria-label="Notice for everyone" maxLength={200} placeholder="Down for an hour tonight at 9" value={form.notice} onChange={(e) => set("notice")(e.target.value)} />
        <div className="flex flex-wrap gap-3"><Select label="Kind of notice" value={form.notice_tone} options={[["news", "News"], ["warning", "Warning, in amber"]]} onChange={set("notice_tone")} />
          <label className="flex items-center gap-2 text-sm">Until<input type="datetime-local" className="field !w-auto !h-10 !text-sm" value={local(form.notice_until)} onChange={(e) => set("notice_until")(e.target.value ? new Date(e.target.value) / 1000 : null)} /></label></div>
        <p className="text-sm text-dim">Without a time it stays until you empty the box.</p></div></Pane>
      <Pane title="Who can come in"><div className="mt-5 space-y-5">
        <Line label="New accounts" note="People who already have an account can always sign in"><Select label="New accounts" value={form.signups} options={[["open", "Anyone"], ["list", "Only people on my list"], ["closed", "Nobody"]]} onChange={set("signups")} /></Line>
        {form.signups === "list" && <List label="My list" note="One per line. A full address, or a domain for everyone there." value={form.guests} onChange={set("guests")} />}
        <List label="Never let in" note="Addresses or domains, account or not. Admins are always let in. Someone who is signed in now stays until they sign out, so block them under People to act at once." value={form.refused} onChange={set("refused")} /></div></Pane>
      <Pane title="Rooms"><div className="mt-5 space-y-5">
        <Line label="Who can open rooms" note="Everyone can still join with a link"><Select label="Who can open rooms" value={form.hosts} options={[["everyone", "Everyone"], ["admins", "Only admins"]]} onChange={set("hosts")} /></Line>
        <Line label="Most guests in a room" note="Applies to rooms opened from now on"><Select label="Most guests in a room" value={String(form.seats)} options={numbers(1, 8, "guest")} onChange={number("seats")} /></Line>
        <Line label="Rooms one person can have open"><Select label="Rooms one person can have open" value={String(form.rooms_each)} options={numbers(1, 10, "room")} onChange={number("rooms_each")} /></Line>
        <Line label="Close a room after its host has been gone for"><Select label="Close a room after its host has been gone for" value={String(form.hours)} options={numbers(1, 24, "hour")} onChange={number("hours")} /></Line></div></Pane>
      <Pane title="Inside rooms" note="Takes effect in open rooms too, within about 20 seconds." className="lg:col-span-2"><div className="mt-5 grid sm:grid-cols-2 gap-x-12 gap-y-5">
        <Toggle label="Cameras and microphones" note="Turning this off also stops the ones that are on" checked={form.cameras} onChange={set("cameras")} />
        <Toggle label="Songs from YouTube" note="Songs from files always work" checked={form.youtube} onChange={set("youtube")} /></div></Pane>
    </div>
    <div className={`sticky bottom-4 z-20 mt-4 flex flex-wrap items-center gap-3 rounded-[24px] glass-deep p-3 pl-5 ${changed ? "" : "invisible"}`}><p className="flex-1 text-sm">{problem ? <span role="alert" className="text-bad">{problem}</span> : "You have changes that aren’t saved."}</p>
      <button className={"btn-quiet"} onClick={() => { setForm(saved); setProblem(""); }}>Discard</button><button className="btn-main" disabled={busy} onClick={save}>Save changes</button></div>
  </>;
}
