"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Lights } from "@/lib/music/lights";
import { quiet } from "@/lib/music/pulse";
import { DEFAULT_LOOK } from "@/lib/music/rules";
import { JoinByCode } from "./JoinByCode";
import { AccountMenu, SiteNotice } from "./SignIn";
import { Glow } from "./ui";

// Two rooms side by side. Whichever you lean towards wakes up: the screen brightens, the garage door rolls up.
export default function Doors() {
  const [near, setNear] = useState(null);
  useEffect(() => { api("/health", { timeout: 30000 }).catch(() => {}); }, []); // wakes an idle server before it is needed
  const lean = (which) => ({ onPointerEnter: () => setNear(which), onPointerLeave: () => setNear(null), onFocus: () => setNear(which), onBlur: () => setNear(null) });
  return (
    <div className="min-h-dvh flex flex-col">
      <SiteNotice />
      <header className="relative z-20 h-16 shrink-0 px-4 sm:px-6 flex items-center justify-between gap-4">
        <p className="wide font-bold text-[17px]">scooch <span className="font-normal text-dim hidden sm:inline">movies and music, together</span></p>
        <div className="flex items-center gap-2"><JoinByCode /><AccountMenu /></div>
      </header>
      <main className="flex-1 grid md:grid-cols-2 gap-1 p-1 pt-0">
        <Link href="/movies" {...lean("movies")} className="group relative overflow-hidden rounded-[6px] min-h-[42dvh] bg-[#07080c] outline-offset-[-4px]">
          <div className={`absolute inset-0 transition-opacity duration-700 ${near === "movies" ? "opacity-100" : "opacity-55"}`}><Glow idle strength={0.9} /></div>
          <div className={`absolute left-1/2 top-[13%] w-[72%] max-w-[620px] aspect-[2.1] -translate-x-1/2 overflow-hidden rounded-[3px] shadow-[0_0_0_6px_#050609] transition-[filter] duration-700 ${near === "movies" ? "brightness-150" : "brightness-100"}`}><Glow idle strength={1} /></div>
          <Seats />
          <div className="absolute inset-x-0 bottom-0 p-6 sm:p-9 bg-gradient-to-t from-[#07080c] via-[#07080c]/70 to-transparent">
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold">Scooch</h1>
            <p className="mt-2 text-lg text-white/75 max-w-[32ch] text-balance">Play a film from your laptop and watch it with friends.</p>
          </div>
        </Link>
        <Link href="/music" {...lean("music")} className="group relative overflow-hidden rounded-[6px] min-h-[42dvh] bg-[#0d0704] outline-offset-[-4px]">
          <GarageDoor open={near === "music"} />
          <div className="absolute inset-x-0 bottom-0 p-6 sm:p-9 bg-gradient-to-t from-[#0d0704] via-[#0d0704]/70 to-transparent">
            <h1 className="sign text-5xl sm:text-6xl lg:text-7xl">OpenGarage</h1>
            <p className="mt-2 text-lg text-white/75 max-w-[32ch] text-balance">Everyone adds songs. The room moves with the music.</p>
          </div>
        </Link>
      </main>
      <footer className="px-6 h-12 flex items-center gap-6 text-sm text-dim"><a href="/privacy" className="hover:text-ink">Privacy</a><a href="https://github.com/dhrumilrupakar/scooch" className="hover:text-ink">Source code</a></footer>
    </div>
  );
}

const Seats = () => (
  <svg className="absolute inset-x-0 bottom-[24%] w-full h-[18%] text-[#050609]" viewBox="0 0 400 60" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    {[0, 1].map((row) => Array.from({ length: 14 }, (_, i) => <rect key={`${row}-${i}`} x={i * 32 - 20 + row * 16} y={10 + row * 18} width="26" height="60" rx="8" fill="currentColor" opacity={row ? 1 : 0.75} />))}
  </svg>
);

export function GarageDoor({ open, look = DEFAULT_LOOK, className = "" }) {
  const canvas = useRef(null), latest = useRef({});
  latest.current = { open, look };
  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, start = performance.now();
    const lights = new Lights(canvas.current, () => {
      const t = (performance.now() - start) / 1000, level = latest.current.open ? 0.85 : 0.16;
      const bands = Float32Array.from({ length: 24 }, (_, b) => level * (0.45 + 0.4 * Math.sin(t * 1.3 + b * 1.9) + 0.25 * Math.sin(t * 2.1 + b * 0.7)));
      return { look: latest.current.look, calm, picture: null, pulse: { ...quiet, level, low: level * 0.6, mid: level * 0.5, high: 0.3, bands, count: Math.floor(t / 1.2), beat: Math.exp(-(t % 1.2) * 3) * level * 0.7 } };
    });
    return () => lights.stop();
  }, []);
  return <canvas ref={canvas} aria-hidden="true" className={`absolute inset-0 size-full ${className}`} />;
}
