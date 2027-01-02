"use client";
import { useEffect, useRef, useState } from "react";
import { Hint, Icon, Initial } from "./base";

const LABELS = { mic: ["microphone", "mic", "micOff"], cam: ["camera", "cam", "camOff"] };

export function useFullScreen() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  return full;
}

export function FaceButtons({ session, faces, dock }) {
  if (!session.state.can.cameras) return null;
  return ["mic", "cam"].map((what) => {
    const [name, on, off] = LABELS[what], active = faces[what];
    const label = `Turn ${active ? "off" : "on"} ${name}`;
    return (
      <Hint key={what} text={label}><button className={dock ? "dock-btn" : `icon-btn ${active ? "!bg-white/18 !text-white" : ""}`} aria-pressed={active} aria-label={label}
        disabled={faces.busy === what} onClick={() => session.faces.toggle(what)}><Icon name={active ? on : off} /></button></Hint>
    );
  });
}

// Sound lives apart from the tiles, so opening full screen or hiding the chat never cuts anyone off.
export function Voices({ session, state }) {
  return state.people.filter((p) => p.id !== session.seat.id && p.mic && state.faces.streams[p.id]?.audio)
    .map((p) => <Voice key={p.id} stream={state.faces.streams[p.id].audio} />);
}

function Voice({ stream }) {
  const ref = useRef(null);
  useEffect(() => {
    const audio = ref.current;
    audio.srcObject = stream;
    const play = () => audio.play().then(stop, () => {});
    const stop = () => { removeEventListener("pointerdown", play); removeEventListener("keydown", play); };
    // After a refresh, browsers hold sound back until you touch the page.
    addEventListener("pointerdown", play); addEventListener("keydown", play);
    play();
    return () => { stop(); audio.srcObject = null; };
  }, [stream]);
  return <audio ref={ref} autoPlay />;
}

export function FaceTiles({ session, state, place }) {
  const { faces } = state, me = session.seat.id;
  const shown = state.people
    .map((p) => (p.id === me ? { ...p, cam: faces.cam, mic: faces.mic, self: true } : p))
    .filter((p) => p.cam || p.mic);
  if (!shown.length) return null;
  const columns = shown.length === 1 ? "lg:grid-cols-1" : shown.length <= 4 ? "lg:grid-cols-2" : "lg:grid-cols-3";
  const crowd = shown.length > 4, floating = place !== "sidebar";
  return (
    <div role="group" aria-label="Cameras" className={floating
      ? `fixed right-3 ${place === "corner" ? "top-3" : "top-16"} z-30 grid gap-2 pointer-events-none ${crowd ? "w-56 grid-cols-2" : "w-40"}`
      : `shrink-0 flex gap-2 overflow-x-auto px-3 pb-2.5 lg:px-0 lg:w-[352px] lg:grid ${columns}`}>
      {shown.map((p) => (
        <Tile key={p.id} person={p} stream={p.self ? faces.self : faces.streams[p.id]?.video} speaking={faces.speaking.includes(p.id)}
          problem={p.self ? null : { blocked: "Can’t connect", connecting: "Connecting…" }[faces.links[p.id] ?? "connecting"]}
          className={floating ? "w-full" : "w-32 shrink-0 lg:w-full"} />
      ))}
    </div>
  );
}

export function Tile({ person, stream, speaking, problem, className }) {
  const ref = useRef(null), { cam, mic, self, name } = person;
  useEffect(() => {
    if (!ref.current) return;
    ref.current.srcObject = stream ?? null;
    if (stream) ref.current.play().catch(() => {});
  }, [stream, cam, problem]);
  return (
    <figure className={`relative aspect-[4/3] overflow-hidden rounded-[16px] bg-raised shadow-[0_0_0_1px_#ffffff1f,0_12px_32px_-12px_#000] ${className}`}>
      <span className="absolute inset-0 grid place-items-center pb-3 text-white/60">{problem ? <span className="text-xs">{problem}</span>
        : <Initial name={name} className="size-12 text-xl" />}</span>
      {cam && !problem && <video ref={ref} muted autoPlay playsInline aria-label={`${name}'s camera`} className={`absolute inset-0 size-full object-cover ${self ? "-scale-x-100" : ""}`} />}
      {speaking && <span className="absolute inset-0 rounded-[16px] shadow-[inset_0_0_0_2px_var(--accent-color)]" aria-hidden="true" />}
      <figcaption className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/75 to-transparent px-3 pb-1.5 pt-6 text-xs">
        <span className="truncate">{self ? "You" : name}</span>{!mic && <span className="shrink-0 text-white/75" title="Microphone off"><Icon name="micOff" size={13} /></span>}
      </figcaption>
    </figure>
  );
}
