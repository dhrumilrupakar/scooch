import { SCENES } from "@/lib/music/rules";

// Real stills of the rooms, so people know what they're opening.
export function Gallery() {
  const [first, ...rest] = SCENES.filter(([id]) => id !== "picture");
  return (
    <section className="mx-auto max-w-[86rem] px-5 sm:px-10 pt-16 sm:pt-28">
      <h2 className="display text-4xl sm:text-6xl max-w-[16ch] text-balance">A room for every song</h2>
      <p className="mt-3 text-dim max-w-[60ch] text-pretty">Change the place, the lights and the effects while you listen, or hang your own picture on the wall. Everything moves with the beat, and a switch calms it down.</p>
      <ul className="mt-8 grid grid-cols-2 lg:grid-cols-3 gap-3">
        {[first, ...rest].map(([id, label], i) => (
          <li key={id} className={`relative overflow-hidden rounded-[14px] ${i === 0 ? "col-span-2 row-span-2" : i === rest.length ? "max-lg:col-span-2" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/scenes/large/${id}.webp`} alt="" loading="lazy" width="960" height="540" className="size-full aspect-video object-cover brightness-90 saturate-[0.7]" />
            <span className={`sign absolute left-0 bottom-0 w-full bg-gradient-to-t from-black/75 to-transparent px-4 pb-2.5 pt-10 ${i === 0 ? "text-4xl" : "text-2xl"}`}>{label}</span></li>))}
      </ul>
      <p className="mt-4 text-dim">Drops, lasers, a mirror ball, smoke and confetti are there when the night needs them.</p>
    </section>
  );
}
