"use client";
import { useEffect, useRef, useState } from "react";
import { VOICES } from "@/lib/sound";
import { cueAt } from "@/lib/subtitle-text";
import { Icon, Menu, Options } from "./ui";

// Choices about how you watch. Each person's own, remembered in their browser.
export function usePreference(name, initial) {
  const [value, setValue] = useState(initial);
  useEffect(() => { try { const saved = JSON.parse(localStorage.getItem(name)); if (saved != null) setValue(saved); } catch {} }, [name]);
  return [value, (next) => { setValue(next); try { localStorage.setItem(name, JSON.stringify(next)); } catch {} }];
}

const SHAPES = [
  ["original", "Original"], ["fill", "Fill the screen", "trims edges"], ["zoom", "Zoom in", "hides black bars"], ["stretch", "Stretch"],
  ["16:9", "16:9"], ["21:9", "21:9"], ["4:3", "4:3"],
];
export function pictureStyle(shape) {
  if (shape === "fill") return { objectFit: "cover" };
  if (shape === "stretch") return { objectFit: "fill" };
  if (shape === "zoom") return { objectFit: "contain", scale: 1.34 };
  const [w, h] = shape.split(":").map(Number);
  // the largest box of that shape that fits, with the picture pulled to its edges
  if (h) return { objectFit: "fill", width: `min(100cqw, ${(w / h) * 100}cqh)`, height: `min(100cqh, ${(h / w) * 100}cqw)` };
  return { objectFit: "contain" };
}

const PLACE = "right-0 bottom-12 w-64 max-h-[calc(100cqh-5rem)] overflow-y-auto";
const Heading = ({ children }) => <p className="px-3 pt-2 pb-1 text-xs text-dim">{children}</p>;

export const PictureMenu = ({ shape, onShape }) => (
  <Menu label="Picture shape" trigger={<Icon name="shape" />} className={PLACE}>
    {(close) => <Options value={shape} options={SHAPES} onPick={(v) => { onShape(v); close(); }} />}
  </Menu>
);

export const SoundMenu = ({ session, sound }) => (
  <Menu label="Sound" trigger={<Icon name="tune" />} className={PLACE}>
    {sound.tracks.length > 1 && <>
      <Heading>Audio track, for everyone</Heading>
      <Options value={sound.choice} options={sound.tracks.map((t) => [t.id, t.label, t.detail, !t.playable])} onPick={(id) => session.sound.choose(id)} />
    </>}
    <Heading>Voices, for everyone</Heading>
    <Options value={sound.voices} options={Object.entries(VOICES).map(([id, v]) => [id, v.label])} onPick={(id) => session.sound.setVoices(id)} />
  </Menu>
);

export function SubtitleMenu({ session, captions, isHost, size, onSize }) {
  const picker = useRef(null), { tracks, choice, loading } = captions;
  const options = [[null, "Off"], ...tracks.map((t) => [t.id, t.label, !t.text ? "picture-based, can't be shown" : t.id === choice && loading ? "loading…" : "", !t.text])];
  return (
    <Menu label="Subtitles" trigger={<span className={choice != null ? "text-white" : ""}><Icon name="subtitles" /></span>} className={PLACE}>
      {(close) => <>
        {!tracks.length && <p className="px-3 py-2 text-sm text-dim">{isHost ? "This file has no subtitles inside." : "This film has no subtitles."}</p>}
        {tracks.length > 0 && <Options value={choice} options={options} onPick={(id) => { session.chooseSubtitles(id); close(); }} />}
        {tracks.length > 0 && <div className="flex gap-1 px-1.5 pt-2 pb-1" role="group" aria-label="Subtitle size">
          {[[0.75, "Small"], [1, "Medium"], [1.35, "Large"]].map(([value, label]) => (
            <button key={value} aria-pressed={size === value} onClick={() => onSize(value)}
              className={`flex-1 h-8 rounded text-xs font-medium transition-colors duration-150 ${size === value ? "bg-white/18" : "text-dim hover:text-ink"}`}>{label}</button>))}
        </div>}
        {isHost && <>
          <button className="w-full rounded px-3 h-9 text-left text-sm text-dim hover:bg-white/10 hover:text-ink transition-colors duration-150" onClick={() => picker.current.click()}>Add a subtitle file</button>
          <input ref={picker} type="file" accept=".srt,.vtt,.ass,.ssa" className="hidden" aria-label="Choose a subtitle file"
            onChange={(e) => { if (e.target.files[0]) session.addSubtitles(e.target.files[0]); e.target.value = ""; close(); }} />
        </>}
      </>}
    </Menu>
  );
}

export function SubtitleLine({ session, captions, size, raised }) {
  const [text, setText] = useState("");
  const { cues, choice } = captions;
  useEffect(() => {
    if (choice == null || !cues.length) return setText("");
    const update = () => setText(cueAt(cues, session.position()));
    update();
    const timer = setInterval(update, 80);
    return () => clearInterval(timer);
  }, [session, cues, choice]);
  if (!text) return null;
  return (
    <div className={`absolute inset-x-0 z-10 flex justify-center px-[5%] text-center pointer-events-none transition-[bottom] duration-300 ${raised ? "bottom-[max(5.5rem,6cqh)]" : "bottom-[5cqh]"}`}>
      <p data-subtitle className="whitespace-pre-line text-balance font-semibold leading-[1.25] text-white [text-shadow:0_0_3px_#000,0_1px_4px_#000,0_0_14px_#000a]"
        style={{ fontSize: `calc(clamp(15px, min(3.4cqw, 5.6cqh), 54px) * ${size})` }}>{text}</p>
    </div>
  );
}
