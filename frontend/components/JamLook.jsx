"use client";
import { useRef } from "react";
import { EFFECTS, FILTERS, LIGHTS, SCENES } from "@/lib/music/rules";
import { Icon } from "./ui";

// Changes show at once in the room behind this panel, for everyone.
export function LookPanel({ session, state, onClose }) {
  const { look } = state.jam, picker = useRef(null);
  const set = (change) => session.act({ do: "look", look: change });
  const scene = (id) => (id === "picture" && !look.picture ? picker.current.click() : set({ scene: id }));
  return (
    <section aria-label="Room look" className="fixed lg:absolute z-50 inset-x-2 bottom-2 lg:left-auto lg:right-3 lg:bottom-16 lg:w-[25rem] max-h-[56dvh] lg:max-h-[calc(100%-5rem)] overflow-y-auto rounded-lg bg-raised/90 backdrop-blur-xl p-4 space-y-5 shadow-[0_16px_48px_#000000b3]">
      <div className="flex items-center"><h2 className="sign text-2xl flex-1">Room look</h2><button className="icon-btn !size-8" aria-label="Close room look" onClick={onClose}><Icon name="close" size={16} /></button></div>
      <Part title="Place"><div className="grid grid-cols-3 gap-2">
        {SCENES.map(([id, label]) => (
          <button key={id} aria-pressed={look.scene === id} onClick={() => scene(id)} className={`relative aspect-video overflow-hidden rounded-[4px] bg-black/40 text-left transition-shadow ${look.scene === id ? "shadow-[0_0_0_2px_#fff]" : "hover:shadow-[0_0_0_2px_#ffffff66]"}`}>
            {id === "picture" ? state.picture && <img src={state.picture.url} alt="" className="absolute inset-0 size-full object-cover" /> : <img src={`/scenes/${id}.webp`} alt="" className="absolute inset-0 size-full object-cover" />}
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2 pt-4 pb-1 text-xs font-medium">{label}</span></button>))}
      </div>
        {look.picture && <button className="mt-2 text-sm text-dim hover:text-ink" onClick={() => picker.current.click()}>Choose another picture</button>}
        <input ref={picker} type="file" accept="image/*" className="hidden" aria-label="Choose a background picture" onChange={(e) => { const [file] = e.target.files; if (file) session.music.addPicture(file).catch((err) => session.set({ notice: err.message })); e.target.value = ""; }} /></Part>
      <Part title="Lights"><div className="flex flex-wrap gap-2">
        {Object.entries(LIGHTS).map(([id, [label, c]]) => (
          <button key={id} aria-pressed={look.lights === id} aria-label={label} title={label} onClick={() => set({ lights: id })}
            className={`h-9 flex-1 min-w-11 rounded-[4px] transition-shadow ${look.lights === id ? "shadow-[0_0_0_2px_#1d222e,0_0_0_4px_#fff]" : "hover:shadow-[0_0_0_2px_#ffffff66]"}`} style={{ background: `linear-gradient(100deg, ${c[1]} 45%, ${c[2]} 55%)` }} />))}
      </div></Part>
      <Part title="Effects"><Chips options={EFFECTS} on={(id) => look.effects.includes(id)} pick={(id) => set({ effects: look.effects.includes(id) ? look.effects.filter((e) => e !== id) : [...look.effects, id] })} /></Part>
      <Part title="Filter"><Chips options={FILTERS} on={(id) => look.filter === id} pick={(id) => set({ filter: id })} /></Part>
    </section>
  );
}
const Part = ({ title, children }) => <div><h3 className="mb-2 text-sm font-medium text-white/80">{title}</h3>{children}</div>;
const Chips = ({ options, on, pick }) => <div className="flex flex-wrap gap-1.5">{options.map(([id, label]) => (
  <button key={id} aria-pressed={on(id)} onClick={() => pick(id)} className={`rounded-md px-3 h-9 text-sm font-medium transition-colors ${on(id) ? "bg-white text-black" : "bg-white/10 hover:bg-white/18"}`}>{label}</button>))}</div>;
