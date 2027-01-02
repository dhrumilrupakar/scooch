"use client";
import { useEffect, useRef } from "react";
import { Lights } from "@/lib/music/lights";
import { quiet } from "@/lib/music/pulse";
import { DEFAULT_LOOK } from "@/lib/music/rules";
import { Glow, Logo } from "./base";

// The two places as scenery: for the front page, the start pages, and whatever stands between you and a room.

export function Cinema({ bright, children }) {
  return (
    <div aria-hidden={children ? undefined : true} className="absolute inset-0 overflow-hidden bg-[#07080c]">
      <div className={`absolute inset-0 transition-opacity duration-700 ${bright ? "opacity-100" : "opacity-55"}`}><Glow idle strength={0.9} /></div>
      <div className={`absolute left-1/2 top-[13%] w-[74%] max-w-[640px] aspect-[2.1] -translate-x-1/2 overflow-hidden rounded-[3px] shadow-[0_0_0_6px_#050609] transition-[filter] duration-700 ${bright ? "brightness-150" : ""}`}><Glow idle strength={1} /></div>
      <Seats />
    </div>
  );
}

const Seats = () => (
  <div className="absolute inset-x-0 bottom-0 h-[40%] text-[#050609]">
    <svg className="w-full h-24 sm:h-32" viewBox="0 0 400 60" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {[0, 1].map((row) => Array.from({ length: 14 }, (_, i) => <rect key={`${row}-${i}`} x={i * 32 - 20 + row * 16} y={10 + row * 18} width="26" height="80" rx="8" fill="currentColor" opacity={row ? 1 : 0.75} />))}
    </svg>
    <div className="absolute inset-x-0 top-24 sm:top-32 bottom-0 bg-current" />
  </div>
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

// Everything that isn't a room or a start page: signing in, joining, endings. Words on one side, the place on the other.
export function Scene({ title, children, app = "movies" }) {
  return (
    <div data-app={app} className="min-h-dvh grid max-lg:content-start lg:grid-cols-[minmax(26rem,1fr)_1.25fr]">
      <main className="relative z-10 order-2 lg:order-1 flex flex-col px-6 sm:px-10 py-8">
        <div className="hidden lg:block"><Logo app={app} /></div>
        <div className="lg:my-auto w-full max-w-sm mx-auto lg:mx-0 space-y-5 py-2 lg:py-12">
          <h1 className={`${app === "music" ? "sign text-5xl" : "text-3xl sm:text-4xl font-semibold"} text-balance break-words`}>{title}</h1>
          {children}
        </div>
      </main>
      <div className="relative order-1 lg:order-2 h-[30dvh] lg:h-auto overflow-hidden">
        {app === "music" ? <GarageDoor open={false} /> : <Cinema />}
        <div className="absolute left-6 top-5 lg:hidden"><Logo app={app} /></div>
      </div>
    </div>
  );
}

export const Loading = ({ children = "One moment…" }) => (
  <main className="min-h-dvh grid place-content-center justify-items-center gap-4 text-dim"><span className="size-6 rounded-full border-2 border-white/20 border-t-white animate-spin" aria-hidden="true" /><p role="status">{children}</p></main>
);
