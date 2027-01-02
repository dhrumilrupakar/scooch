"use client";
import { useEffect, useRef, useState } from "react";
import { LENGTH, paint } from "@/lib/ferry";
import { formatTime } from "@/lib/media";
import { Icon } from "./base";

// The whole idea in one picture: one play button, and everyone's screen answers.
const SCREENS = [["You", "on your laptop", "col-span-2 sm:w-[55%]", true], ["Ben", "on his laptop", "sm:w-[28%]", true], ["Noor", "on her phone", "sm:w-[17%]", false]];

export function Together() {
  const box = useRef(null), at = useRef(13), [playing, setPlaying] = useState(false), [time, setTime] = useState(13), draw = useRef(() => {});
  useEffect(() => {
    const film = document.createElement("canvas"); film.width = 640; film.height = 360;
    const ctx = film.getContext("2d"), screens = [...box.current.querySelectorAll("canvas")].map((c) => c.getContext("2d"));
    draw.current = () => { paint(ctx, at.current); for (const s of screens) s.drawImage(film, 0, 0, s.canvas.width, s.canvas.height); };
    draw.current();
  }, []);
  useEffect(() => {
    if (!playing) return;
    let frame, last = performance.now(), painted = 0, seen = true;
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); watch.observe(box.current);
    const step = (now) => {
      frame = requestAnimationFrame(step);
      const passed = Math.min(0.25, (now - last) / 1000); last = now;
      if (!seen) return;
      at.current = (at.current + passed) % LENGTH;
      if (now - painted < 30) return;
      painted = now; draw.current(); setTime(at.current);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [playing]);
  return (
    <figure ref={box} className="m-0" aria-label="Three screens showing the same film at the same moment">
      <div className="grid grid-cols-2 gap-x-5 gap-y-7 items-end sm:flex sm:gap-[3%]">
        {SCREENS.map(([who, where, size, laptop], i) => (
          <div key={who} className={size}>
            <div className={`overflow-hidden bg-black shadow-[0_0_0_1px_#ffffff26,0_30px_70px_-30px_#000] ${laptop ? "rounded-t-[12px] p-[5px] pb-2" : "rounded-[16px] p-[5px]"}`}>
              <canvas width={i ? 480 : 1280} height={i ? 270 : 720} aria-hidden="true" className={`block w-full aspect-video ${laptop ? "rounded-t-[8px]" : "rounded-[11px]"}`} /></div>
            {laptop && <div aria-hidden="true" className="-mx-[3%] h-2 rounded-b-[10px] bg-[#23292b] shadow-[inset_0_1px_0_#ffffff2b]" />}
            <p className="mt-3.5 leading-snug">{who}<span className="block text-sm text-dim">{where}</span></p>
          </div>))}
      </div>
      <figcaption className="mt-7 flex items-center gap-4 sm:max-w-[55%]">
        <button className="btn-main !size-12 !p-0 shrink-0" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)}><Icon name={playing ? "pause" : "play"} size={24} /></button>
        <div className="seek flex-1" style={{ "--at": time / LENGTH }}><div className="rail" />
          <input type="range" aria-label="Move through the film" aria-valuetext={formatTime(time)} min="0" max={LENGTH - 0.1} step="0.1" value={time} onChange={(e) => { at.current = Number(e.target.value); setTime(at.current); draw.current(); }} /></div>
        <span className="w-10 text-sm text-dim tabular-nums">{formatTime(time)}</span>
      </figcaption>
    </figure>
  );
}
