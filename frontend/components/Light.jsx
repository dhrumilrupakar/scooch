"use client";
import { useEffect, useRef } from "react";
import { Liquid } from "@/lib/liquid";

// The flowing light. Anything marked data-lens beside it in the page becomes a pane of glass over it.
export function Light({ app = "movies", split = false, near = 0, glow = 1, className = "" }) {
  const canvas = useRef(null), latest = useRef({});
  latest.current = { warm: app === "music" ? 1 : 0, split: split ? 1 : 0, near, glow };
  useEffect(() => {
    const el = canvas.current, liquid = new Liquid(el, () => ({ ...latest.current, lenses: el.parentElement?.querySelectorAll("[data-lens]") ?? [] }));
    return () => liquid.stop();
  }, []);
  // Without WebGL the gradient underneath stands in.
  return <canvas ref={canvas} aria-hidden="true" className={`absolute inset-0 size-full pointer-events-none ${className}`} style={{ background: split ? "linear-gradient(110deg, #06403d, #0b0810 50%, #5a1f0c)" : app === "music" ? "linear-gradient(150deg, #0b0406 30%, #6b260f)" : "linear-gradient(150deg, #030a0a 30%, #0a514c)" }} />;
}
