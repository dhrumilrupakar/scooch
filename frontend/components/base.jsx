"use client";
import { useEffect, useId, useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "./ui/alert-dialog";
import { Popover, PopoverContent, PopoverPortal, PopoverTrigger } from "./animate-ui/popover";
import { Switch as SwitchBase, SwitchThumb } from "./animate-ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { layer } from "@/lib/layer";
import { cn } from "@/lib/utils";

const PATHS = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none" />,
  replay: <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" />,
  volume: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.5z" fill="currentColor" /><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11" /></>,
  muted: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.5z" fill="currentColor" /><path d="m16 9.500 5 5m0-5-5 5" /></>,
  full: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  file: <path d="M4 7a2 2 0 0 1 2-2h4l2 2.500h6a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />,
  gear: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  link: <path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  mic: <><rect x="9" y="3.500" width="6" height="11" rx="3" fill="currentColor" stroke="none" /><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3" /></>,
  micOff: <><rect x="9" y="3.500" width="6" height="11" rx="3" /><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3M4 4l16 16" /></>,
  cam: <path d="M4.500 6.500h9a1.500 1.500 0 0 1 1.500 1.500v2.200l4.500-2.700v9L15 13.800V16a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 3 16V8a1.500 1.500 0 0 1 1.500-1.500z" fill="currentColor" />,
  camOff: <path d="M4.500 6.500h9a1.500 1.500 0 0 1 1.500 1.500v2.200l4.500-2.700v9L15 13.800V16a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 3 16V8a1.500 1.500 0 0 1 1.500-1.500zM4 3.500l16 17" />,
  subtitles: <><rect x="3.500" y="5.500" width="17" height="13" rx="2" /><path d="M7 14.500h4M13.500 14.500H17M7 11h2M11.500 11H17" /></>,
  tune: <path d="M5 10v4M9 7v10M13 4.500v15M17 8.500v7M21 11v2" />,
  shape: <><rect x="3.500" y="6" width="17" height="12" rx="1.500" /><path d="M7 12h10M9 9.800 6.800 12 9 14.200M15 9.800l2.200 2.200-2.200 2.200" /></>,
  prev: <><path d="M19 5v14L9 12z" fill="currentColor" stroke="none" /><path d="M6 5.500v13" /></>,
  back10: <><path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500M4.500 4v4h4" /><path d="M9.500 15v-5l-1.300.9M12.300 12.500c0-1.700.6-2.500 1.500-2.500s1.500.8 1.500 2.500-.6 2.500-1.500 2.500-1.500-.8-1.500-2.500z" strokeWidth="1.400" /></>,
  on10: <><path d="M19.500 12a7.500 7.500 0 1 1-2.400-5.500M19.500 4v4h-4" /><path d="M9.500 15v-5l-1.300.9M12.300 12.500c0-1.700.6-2.500 1.500-2.500s1.500.8 1.500 2.500-.6 2.500-1.500 2.500-1.500-.8-1.500-2.500z" strokeWidth="1.400" /></>,
  shuffle: <path d="M4 7h3.500l9 10H20M4 17h3.500l2.500-2.800M13.500 9.800 16.500 7H20M17.500 4.500 20 7l-2.500 2.500M17.500 14.500 20 17l-2.500 2.500" />,
  repeat: <path d="M5 11.500V10a3 3 0 0 1 3-3h11M16.500 4.500 19 7l-2.500 2.500M19 12.500V14a3 3 0 0 1-3 3H5M7.500 14.500 5 17l2.500 2.500" />,
  repeat1: <><path d="M5 11.500V10a3 3 0 0 1 3-3h11M16.500 4.500 19 7l-2.500 2.500M19 12.500V14a3 3 0 0 1-3 3H5M7.500 14.500 5 17l2.500 2.500" /><path d="M11 10.800l1.300-.8v4.200" strokeWidth="1.600" /></>,
  layout: <><rect x="3.500" y="5" width="17" height="14" rx="2" /><path d="M14.500 5v14M14.500 12h6" /></>,
  list: <><path d="M4 7h11M4 12h7M4 17h7" /><path d="M17 17.500V9l3.500 1.500" /><circle cx="15" cy="17.500" r="2" fill="currentColor" stroke="none" /></>,
  next: <><path d="M5 5v14l10-7z" fill="currentColor" stroke="none" /><path d="M18 5.500v13" /></>,
  up: <path d="M12 19V6M6 11.500 12 5.500l6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  lights: <><path d="M12 3v3M4.500 6.500l2 2M19.500 6.500l-2 2" /><path d="M6.500 15a5.500 5.500 0 0 1 11 0z" fill="currentColor" /><path d="M9 19h6" /></>,
  mask: <><path d="M4 6.500c5-1.800 11-1.800 16 0 .5 7-2.500 11-5.500 11-1.300 0-1.800-1.200-2.500-1.200s-1.200 1.200-2.500 1.200C6.500 17.500 3.500 13.500 4 6.500z" /><path d="M7.500 10.500h3M13.500 10.500h3" /></>,
  queue: <path d="M4 6.500h16M4 12h10M4 17.500h10M17.500 13.500v6l4-3z" />,
  people: <><circle cx="9" cy="8.500" r="3.200" /><path d="M3.500 19a5.500 5.500 0 0 1 11 0M15.500 5.600a3.200 3.200 0 0 1 0 5.800M17 14a5.500 5.500 0 0 1 3.500 5" /></>,
  smile: <><circle cx="12" cy="12" r="8.500" /><path d="M8.500 14a4 4 0 0 0 7 0M9 9.500v.5M15 9.500v.5" /></>,
  down: <path d="m6 9.500 6 6 6-6" />,
  back: <path d="M19 12H6M11.500 6l-6 6 6 6" />,
  seat: <path d="M7 4.500h10a1.500 1.500 0 0 1 1.500 1.500v6h-13V6A1.500 1.500 0 0 1 7 4.500zM4 12.500h16V17a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17z" fill="currentColor" stroke="none" />,
  check: <path d="m5 12.500 4.500 4.500L19 7.500" />,
  chat: <path d="M5 5h14v11h-7l-4 3.500V16H5z" />,
  send: <path d="M5 12h13M12.500 6l6 6-6 6" />,
  exit: <path d="M10 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h4M14 8l4 4-4 4M18 12H9" />,
};
export const Icon = ({ name, size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
);

export const Logo = ({ app = "movies" }) => (
  <a href="/" className="inline-flex items-baseline gap-2 rounded hover:opacity-80 transition-opacity duration-200" aria-label={app === "music" ? "OpenGarage by Scooch, back to start" : "Scooch, back to start"}>
    {app === "music" ? <><span className="sign !font-medium text-2xl">OpenGarage</span><span className="text-sm text-dim hidden sm:inline">by Scooch</span></> : <span className="wide font-semibold text-xl">scooch</span>}</a>);

export const Field = ({ label, hint, inputRef, ...props }) => (
  <label className="block">
    <span className="block mb-1.5 text-sm font-medium">{label}{hint && <span className="font-normal text-dim"> {hint}</span>}</span>
    <input ref={inputRef} className="field" {...props} />
  </label>
);

export const ErrorText = ({ children }) => children ? <p role="alert" className="text-sm text-bad text-pretty">{children}</p> : null;
export const Spinner = () => <span className="inline-block size-5 rounded-full border-2 border-white/25 border-t-white animate-spin" aria-hidden="true" />;

// Someone without a picture of themselves.
export const Initial = ({ name, className }) => (
  <span aria-hidden="true" className={cn("grid place-items-center size-9 shrink-0 rounded-full bg-white/12 text-sm font-semibold", className)}>{[...(name || "?")][0]?.toUpperCase()}</span>
);

export const Hint = ({ text, side = "top", children }) => (
  <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent side={side} sideOffset={8}>{text}</TooltipContent></Tooltip>
);

// A button that opens a small panel. Children may be a function, which is given a way to close it.
export function Menu({ label, trigger, className, triggerClass = "icon-btn !w-auto min-w-10 px-2 text-sm font-medium data-[state=open]:bg-white/15", side = "top", align = "end", children }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={triggerClass} aria-label={label} title={label}>{trigger}</PopoverTrigger>
      <PopoverPortal container={layer()}>
        <PopoverContent side={side} align={align} sideOffset={10} collisionPadding={10} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }} initial={{ opacity: 0, scale: 0.96 }} exit={{ opacity: 0, scale: 0.98 }}
          className={cn("z-[70] w-64 max-h-[min(70dvh,var(--radix-popover-content-available-height))] origin-(--radix-popover-content-transform-origin) overflow-y-auto glass-deep rounded-3xl p-1.5 text-ink outline-none", className)}>
          {typeof children === "function" ? children(() => setOpen(false)) : children}
        </PopoverContent>
      </PopoverPortal>
    </Popover>
  );
}

export const Options = ({ value, options, onPick }) => options.map(([v, text, note, disabled]) => (
  <button key={String(v)} aria-pressed={v === value} disabled={disabled} onClick={() => onPick(v)}
    className="flex w-full items-center gap-3 rounded-[16px] px-3.5 min-h-10 py-1.5 text-left text-sm transition-colors duration-150 enabled:hover:bg-white/10 disabled:opacity-50">
    <span className="flex-1 min-w-0 break-words">{text}{note && <span className="text-dim"> {note}</span>}</span>
    <span className={v === value ? "text-accent" : "invisible"}><Icon name="check" size={16} /></span>
  </button>));

export function Toggle({ label, note, checked, onChange }) {
  const id = useId();
  return (
    <div className="flex items-center gap-4">
      <label htmlFor={id} className="text-sm flex-1 cursor-pointer">{label}{note && <span className="block text-dim">{note}</span>}</label>
      <SwitchBase id={id} checked={checked} onCheckedChange={onChange} className="flex h-6 w-10 shrink-0 items-center justify-start rounded-full bg-white/22 p-[3px] transition-colors duration-200 data-[state=checked]:justify-end data-[state=checked]:bg-accent">
        <SwitchThumb className="block h-[18px] w-[18px] rounded-full bg-white" pressedAnimation={{ width: 22 }} /></SwitchBase>
    </div>
  );
}

// Asks before something that can't be taken back.
export function Confirm({ open, onOpenChange, title, children, action, cancel = "Cancel", onConfirm }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const words = useRef({}); // keep the words while the box fades away
  if (open) words.current = { title, children, action };
  ({ title, children, action } = words.current);
  async function go(e) {
    e.preventDefault(); setBusy(true); setError("");
    try { await onConfirm(); onOpenChange(false); } catch (err) { setError(err.message); }
    setBusy(false);
  }
  return (
    <AlertDialog open={open} onOpenChange={(v) => { setError(""); onOpenChange(v); }}>
      <AlertDialogContent className="z-[80] max-w-sm glass-deep gap-5 rounded-[28px] border-0">
        <AlertDialogHeader className="text-left place-items-start"><AlertDialogTitle className="text-xl font-medium text-balance">{title}</AlertDialogTitle>
          <AlertDialogDescription className={children ? "text-pretty" : "sr-only"}>{children || title}</AlertDialogDescription></AlertDialogHeader>
        <ErrorText>{error}</ErrorText>
        <AlertDialogFooter className="flex-row justify-end">
          <AlertDialogCancel className="btn-quiet border-0">{cancel}</AlertDialogCancel>
          <AlertDialogAction className="btn-main" disabled={busy} onClick={go}>{action}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// Paints the surroundings with a tiny, heavily blurred copy of whatever is on screen.
// Without a film it moves between the colors of a few imagined scenes.
const SCENES = [["#16324a", "#2c6173", "#0c1420"], ["#5a3416", "#a8662c", "#1b110b"], ["#3a4456", "#8694a8", "#161b26"], ["#3b1d2b", "#7c3a45", "#140c14"]];
export function Glow({ video, strength = 0.6, idle = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current, ctx = canvas.getContext("2d"), box = canvas.parentElement;
    const fit = () => { canvas.style.transform = `scale(${box.clientWidth / 320}, ${box.clientHeight / 180})`; };
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let scene = 0, count = 0;
    const paint = () => {
      const v = video?.current;
      if (v?.videoWidth && v.readyState >= 2) {
        ctx.globalAlpha = 0.22; // blend with earlier frames so cuts glide instead of flicker
        ctx.drawImage(v, 0, 0, 32, 18);
        return;
      }
      ctx.globalAlpha = count ? 0.03 : 1;
      if (!idle) { ctx.globalAlpha = 0.15; ctx.fillStyle = "#0b0d12"; ctx.fillRect(0, 0, 32, 18); return; }
      if (still && count) return;
      if (++count % 50 === 0) scene = (scene + 1) % SCENES.length;
      const [left, middle, right] = SCENES[scene];
      const g = ctx.createLinearGradient(0, 4, 32, 14);
      g.addColorStop(0, left); g.addColorStop(0.45, middle); g.addColorStop(1, right);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 18);
    };
    paint();
    const timer = setInterval(() => { if (!document.hidden) paint(); }, 100);
    return () => { clearInterval(timer); observer.disconnect(); };
  }, [video, idle]);
  return <canvas ref={ref} width="32" height="18" aria-hidden="true" className="glow left-0 top-0" style={{ opacity: strength }} />;
}
