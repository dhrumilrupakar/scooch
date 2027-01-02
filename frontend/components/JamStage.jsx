"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SHAPES, SIDES, arrange, inMiddle, sideAt } from "@/lib/music/layout";
import { Tile } from "./Faces";
import { usePreference } from "./Viewing";
import { Icon, Initial, Menu, Options } from "./base";

const SHAPE_NAMES = [["auto", "Automatic"], ["16:9", "16:9", "widescreen"], ["4:3", "4:3", "older videos"], ["1:1", "1:1", "square"], ["9:16", "9:16", "upright"], ["fill", "Fill the space"]];
const SIDE_NAMES = { right: "Right", left: "Left", top: "Top", bottom: "Bottom" };
const wordy = (sides) => sides.map((s) => [s, SIDE_NAMES[s]]);

export function useStage() {
  const [shape, setShape] = usePreference("video-shape", "auto"), [others, setOthers] = usePreference("faces-side", "right"), [self, setSelf] = usePreference("self-side", "with");
  return { shape, setShape, others: SIDES.includes(others) ? others : "right", setOthers, self: SIDES.includes(self) ? self : "with", setSelf };
}

export const LayoutMenu = ({ stage, video, cameras }) => (
  <Menu label="Layout" side="top" trigger={<Icon name="layout" />} triggerClass="icon-btn !size-11 data-[state=open]:bg-white/20" className="w-64">
    {video && <><p className="px-3 pt-2 pb-1 text-sm text-dim">Shape of the video</p><Options value={stage.shape} options={SHAPE_NAMES} onPick={stage.setShape} /></>}
    {video && <><p className="px-3 pt-3 pb-1 text-sm text-dim">Everyone’s cameras</p><Options value={stage.others} options={wordy(SIDES)} onPick={stage.setOthers} /></>}
    <p className="px-3 pt-3 pb-1 text-sm text-dim">Your own camera</p><Options value={stage.self} options={[["with", "With the others"], ...wordy(SIDES)]} onPick={stage.setSelf} />
    {cameras && <p className="px-3 py-2 text-sm text-dim text-pretty">You can also drag a camera to another side.</p>}
  </Menu>);

// The video in the middle, cameras along a side of their own, and the names of everyone without one on top.
export function Crew({ session, state, song, stage }) {
  const { faces } = state, me = session.seat.id, root = useRef(null), [size, setSize] = useState(null), [drag, setDrag] = useState(null);
  useLayoutEffect(() => {
    const measure = () => setSize({ w: root.current.clientWidth, h: root.current.clientHeight }), watch = new ResizeObserver(measure);
    measure(); watch.observe(root.current);
    return () => watch.disconnect();
  }, []);
  const everyone = state.people.map((p) => (p.id === me ? { ...p, cam: faces.cam, mic: faces.mic, self: true } : p));
  const seen = everyone.filter((p) => p.cam), rest = everyone.filter((p) => !p.cam), youtube = song?.kind === "youtube";
  const ratio = !youtube ? null : stage.shape === "auto" ? (song.tall ? SHAPES["9:16"] : SHAPES["16:9"]) : stage.shape === "fill" ? "fill" : SHAPES[stage.shape];
  const sideOf = (p) => (p.self && stage.self !== "with" ? stage.self : youtube ? stage.others : "middle");
  const plan = size && arrange({ ...size, ratio, faces: seen.map((p) => ({ id: p.id, side: sideOf(p) })) });

  // Pick a camera up and let it go near another side. Your own moves alone; anyone else's moves them all.
  function grab(e, person) {
    if (e.button || !plan || (!youtube && !person.self)) return; // without a video the others stand in the middle
    const box = root.current.getBoundingClientRect(), from = { x: e.clientX, y: e.clientY }, el = e.currentTarget;
    const tube = root.current.querySelector("[data-tube]"); // another website's frame would swallow the movement on its way across
    if (tube) tube.style.pointerEvents = "none";
    el.setPointerCapture(e.pointerId);
    const at = (v) => ({ dx: v.clientX - from.x, dy: v.clientY - from.y, side: (!youtube && inMiddle(v.clientX - box.left, v.clientY - box.top, box.width, box.height)) ? "with" : sideAt(v.clientX - box.left, v.clientY - box.top, box.width, box.height) });
    let now = null;
    const move = (v) => { const next = at(v); if (now || Math.hypot(next.dx, next.dy) > 6) { now = next; setDrag({ id: person.id, ...next }); } };
    const end = (v) => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", end);
      setDrag(null);
      if (tube) tube.style.pointerEvents = "";
      if (now && v.type === "pointerup") (person.self ? stage.setSelf : stage.setOthers)(now.side);
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  }
  const spot = ({ x, y, w, h }) => ({ left: x, top: y, width: w, height: h });
  const glide = "transition-[left,top,width,height] duration-500 ease-out";
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 px-3 sm:px-5 pt-1 pb-3">
      <ul aria-label="Listening" className={`shrink-0 flex flex-wrap justify-center gap-2 ${rest.length ? "" : "hidden"}`}>
        {rest.map((p) => <li key={p.id} className={`flex items-center gap-2 rounded-full glass pl-1 pr-3.5 h-9 text-sm transition-shadow ${faces.speaking.includes(p.id) ? "!shadow-[0_0_0_2px_var(--accent-color)]" : ""}`}>
          <Initial name={p.name} className="size-7 text-xs" />{p.self ? "You" : p.name}{p.mic && <Icon name="mic" size={14} />}</li>)}
      </ul>
      <div ref={root} className="relative flex-1 min-h-0">
        {youtube && <div className={`absolute ${glide}`} style={plan?.video ? spot(plan.video) : { inset: 0 }}><TubeBox music={session.music} /></div>}
        {drag && drag.side !== "with" && <div aria-hidden="true" className={`absolute rounded-[20px] bg-white/8 shadow-[inset_0_0_0_2px_#ffffff59] ${{ left: "inset-y-0 left-0 w-1/5", right: "inset-y-0 right-0 w-1/5", top: "inset-x-0 top-0 h-1/4", bottom: "inset-x-0 bottom-0 h-1/4" }[drag.side]}`} />}
        <div role="group" aria-label="Cameras" className={seen.length ? "" : "hidden"}>
          {plan && seen.map((p) => { const held = drag?.id === p.id; return (
            <div key={p.id} data-face={p.self ? "you" : p.name} title={p.self ? "Drag to another side" : youtube ? "Drag to move the cameras" : undefined} onPointerDown={(e) => grab(e, p)}
              className={`absolute touch-none select-none ${held ? "z-20 cursor-grabbing opacity-90" : `${p.self || youtube ? "cursor-grab" : ""} ${glide}`}`} style={{ ...spot(plan.tiles[p.id]), transform: held ? `translate(${drag.dx}px, ${drag.dy}px) scale(1.03)` : undefined }}>
              <Tile person={p} stream={p.self ? faces.self : faces.streams[p.id]?.video} speaking={faces.speaking.includes(p.id)}
                problem={p.self ? null : { blocked: "Can’t connect", connecting: "Connecting…" }[faces.links[p.id] ?? "connecting"]} className="!aspect-auto size-full" /></div>); })}
        </div>
      </div>
    </div>
  );
}

function TubeBox({ music }) {
  const box = useRef(null);
  useEffect(() => { music.tube.mount(box.current); return () => music.tube.unmount(); }, [music]);
  return <div ref={box} data-tube className="size-full overflow-hidden rounded-[16px] bg-black shadow-[0_0_0_1px_#ffffff1f]" />;
}
