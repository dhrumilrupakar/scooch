"use client";
import { useRef } from "react";
import { EFFECTS, FILTERS, LIGHTS, SCENES } from "@/lib/music/rules";
import { Tabs, TabsContent, TabsHighlight, TabsHighlightItem, TabsList, TabsTrigger } from "./animate-ui/tabs";
import { Icon, Menu } from "./base";

// Changes show at once in the room behind this panel, for everyone.
export function LookPanel({ session, state }) {
  const { look } = state.jam, picker = useRef(null);
  const set = (change) => session.act({ do: "look", look: change });
  const scene = (id) => (id === "picture" && !look.picture ? picker.current.click() : set({ scene: id }));
  return <>
    <input ref={picker} type="file" accept="image/*" className="hidden" aria-label="Choose a background picture" onChange={(e) => { const [file] = e.target.files; if (file) session.music.addPicture(file).catch((err) => session.set({ notice: err.message })); e.target.value = ""; }} />
    <Menu label="Room look" side="top" align="center" trigger={<Icon name="lights" />} triggerClass="dock-btn data-[state=open]:bg-white/20" className="w-[min(94vw,31rem)] p-4">
      <Tabs defaultValue="place">
        <TabsHighlight className="absolute inset-0 rounded-full bg-white/18"><TabsList className="flex rounded-full bg-black/30 p-1">
          {[["place", "Place"], ["lights", "Lights"], ["effects", "Effects"], ["filter", "Filter"]].map(([id, label]) => (
            <TabsHighlightItem key={id} value={id} className="flex-1"><TabsTrigger value={id} className="relative z-10 w-full h-9 rounded-full text-sm font-medium text-dim transition-colors data-[state=active]:text-ink">{label}</TabsTrigger></TabsHighlightItem>))}
        </TabsList></TabsHighlight>
        <TabsContent value="place" transition={QUICK} className="pt-4">
<div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {SCENES.map(([id, label]) => (
          <button key={id} aria-pressed={look.scene === id} onClick={() => scene(id)} className={`relative aspect-video overflow-hidden rounded-[14px] bg-black/40 text-left transition-shadow ${look.scene === id ? "shadow-[0_0_0_2px_#fff]" : "hover:shadow-[0_0_0_2px_#ffffff66]"}`}>
            {id === "picture" ? state.picture && <img src={state.picture.url} alt="" className="absolute inset-0 size-full object-cover" /> : <img src={`/scenes/${id}.webp`} alt="" className="absolute inset-0 size-full object-cover brightness-90 saturate-[0.7]" />}
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2.5 pt-5 pb-1.5 text-xs font-medium">{label}</span></button>))}
      </div>
        {look.picture && <button className="mt-2 text-sm text-dim hover:text-ink" onClick={() => picker.current.click()}>Choose another picture</button>}</TabsContent>
        <TabsContent value="lights" transition={QUICK} className="pt-4"><div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {Object.entries(LIGHTS).map(([id, [label, c]]) => (
          <button key={id} aria-pressed={look.lights === id} aria-label={label} title={label} onClick={() => set({ lights: id })}
            className={`relative h-16 overflow-hidden rounded-[14px] transition-shadow ${look.lights === id ? "shadow-[0_0_0_2px_var(--raised),0_0_0_4px_#fff]" : "hover:shadow-[0_0_0_2px_#ffffff66]"}`} style={{ background: `linear-gradient(100deg, ${c[1]} 45%, ${c[2]} 55%)` }}>
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2.5 pt-5 pb-1.5 text-left text-xs font-medium text-white">{label}</span></button>))}
        </div></TabsContent>
        <TabsContent value="effects" transition={QUICK} className="pt-4"><Chips options={EFFECTS} on={(id) => look.effects.includes(id)} pick={(id) => set({ effects: look.effects.includes(id) ? look.effects.filter((e) => e !== id) : [...look.effects, id] })} /></TabsContent>
        <TabsContent value="filter" transition={QUICK} className="pt-4"><Chips options={FILTERS} on={(id) => look.filter === id} pick={(id) => set({ filter: id })} /></TabsContent>
      </Tabs>
    </Menu>
  </>;
}
const QUICK = { duration: 0.15 };
const Chips = ({ options, on, pick }) => <div className="flex flex-wrap gap-2">{options.map(([id, label]) => (
  <button key={id} aria-pressed={on(id)} onClick={() => pick(id)} className={`rounded-full px-4 h-11 text-sm font-medium transition-colors ${on(id) ? "bg-ink text-bg" : "bg-white/10 hover:bg-white/18"}`}>{label}</button>))}</div>;
