"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/lib/account";
import { api } from "@/lib/api";
import { handOver } from "@/lib/handoff";
import { loadName, saveName, saveSeat } from "@/lib/identity";
import { ACCEPT, canHost, checkFile, formatSize, formatTime } from "@/lib/media";
import { JoinByCode } from "./JoinByCode";
import { AccountMenu } from "./SignIn";
import NumberFlow from "@number-flow/react";
import { ErrorText, Field, Glow, Icon, Logo } from "./base";
import { Light } from "./Light";
import { BorderBeam } from "./magicui/border-beam";

export default function Landing() {
  const router = useRouter(), { user } = useAccount();
  const video = useRef(null), picker = useRef(null), nameField = useRef(null);
  const [hosting, setHosting] = useState(true);
  const [file, setFile] = useState(null);
  const [about, setAbout] = useState("");
  const [dragging, setDragging] = useState(false);
  const [form, setForm] = useState({ display_name: "", name: "", password: "", max_viewers: 8 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bind = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  useEffect(() => { api("/health", { timeout: 30000 }).catch(() => {}); }, []); // wakes an idle server before it is needed
  useEffect(() => { setHosting(canHost()); }, []);
  useEffect(() => { setForm((f) => ({ ...f, display_name: f.display_name || loadName() || user?.name || "" })); }, [user]);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    video.current.src = url;
    video.current.play().catch(() => {});
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function choose(files) {
    const next = files?.[0];
    if (!next) return;
    const problem = checkFile(next);
    setError(problem || "");
    if (problem) return;
    setAbout(formatSize(next.size));
    setFile(next);
    if (!form.display_name) nameField.current.focus();
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const who = form.display_name.trim();
      const title = form.name.trim() || `${who}'s room`.slice(0, 60);
      const seat = await api("/rooms", { method: "POST", body: { display_name: who, name: title, password: form.password || null, max_viewers: Number(form.max_viewers) } });
      saveName(who); saveSeat(seat);
      handOver(file && [file]);
      router.push(`/r/${seat.code}`);
    } catch (err) { setError(err.message); setBusy(false); }
  }

  const drop = hosting && {
    onDragOver: (e) => { e.preventDefault(); setDragging(true); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); },
    onDrop: (e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files); },
  };

  return (
    <div {...drop} data-app="movies" className="relative min-h-dvh flex flex-col overflow-clip">
      <Light glow={file ? 0.35 : dragging ? 1.35 : 1} className="!h-dvh [mask-image:linear-gradient(#000_70%,transparent)]" />
      <div className="absolute inset-x-0 top-0 h-dvh shade [--at:12%_62%] pointer-events-none" />
      <header className="relative z-20 mx-auto w-full max-w-[86rem] px-5 sm:px-10 h-20 flex items-center justify-between gap-6"><Logo /><div className="flex items-center gap-3"><div className="hidden sm:block"><JoinByCode /></div><AccountMenu /></div></header>
      <main className={`relative mx-auto w-full max-w-[86rem] flex-1 px-5 sm:px-10 pt-4 pb-14 grid gap-8 lg:gap-12 items-center ${hosting ? "lg:grid-cols-[1fr_22rem] xl:grid-cols-[1fr_24rem]" : ""}`}>
        <section className="relative self-stretch flex flex-col justify-center min-h-[22rem]">
          {/* Once a film is chosen it takes the place of the words, and its own light spills around it. */}
          <div className={file ? "relative my-auto" : "hidden"}>
            <div className="spill absolute -inset-x-[14%] -inset-y-[18%]"><Glow video={video} strength={0.9} /></div>
            <div className="relative aspect-video overflow-hidden rounded-[22px] bg-black shadow-[0_0_0_1px_#ffffff24,0_40px_90px_-30px_#000]">
              <video ref={video} muted loop playsInline className="absolute inset-0 size-full object-cover"
                onLoadedMetadata={(e) => { const v = e.target; setAbout([formatTime(v.duration), v.videoHeight && `${v.videoWidth}×${v.videoHeight}`, formatSize(file.size)].filter(Boolean).join("   ")); }}
                onError={() => file && setAbout("This browser can't play it as it is. The room shows you how to convert it.")} />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
              {file && <BorderBeam size={220} duration={7} borderWidth={3} colorFrom="#86f3e9" colorTo="#f0cdff" />}
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8 flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0 flex-1 basis-60">{file && <h1 className="text-2xl sm:text-3xl font-medium break-words line-clamp-2">{file.name}</h1>}<p className="mt-1.5 text-white/80 whitespace-pre-wrap tabular-nums">{about}</p></div>
                <button className="btn-quiet backdrop-blur-xl" onClick={() => picker.current.click()}>Choose another</button>
              </div>
            </div>
          </div>
          {!file && <>
            <h1 className="display text-[clamp(3.1rem,7.6vw,7.25rem)] max-w-[9ch]">{dragging ? "Let it go here." : "Your film, everyone’s screen."}</h1>
            <p className="mt-6 text-lg sm:text-xl text-white/85 max-w-[40ch] text-pretty">{hosting
              ? "Friends open your link and watch it live, straight from your computer. Nothing is uploaded."
              : "To play your own films, open this page in Chrome or Edge on a computer. On this device you can join a friend’s room with their code."}</p>
            {hosting ? <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button className="btn-main !h-13 !px-7" onClick={() => picker.current.click()}>Choose a film</button>
              <span className="text-white/75 hidden sm:block">or drop it anywhere on this page</span>
            </div> : <div className="mt-8"><JoinByCode /></div>}
          </>}
          <input ref={picker} type="file" accept={ACCEPT} className="hidden" aria-label="Choose a video or audio file" onChange={(e) => { choose(e.target.files); e.target.value = ""; }} />
        </section>

        {hosting && (
          <form onSubmit={submit} aria-label="Your room" data-lens="" className="pane relative overflow-hidden rounded-[32px]">
            <div className="bg-black/55 p-6 sm:p-7 space-y-4">
              <h2 className="text-[1.7rem] font-light leading-tight pb-1 break-words">{form.name.trim() || "Tonight’s room"}</h2>
              <Field inputRef={nameField} label="Your name" required maxLength={32} autoComplete="nickname" {...bind("display_name")} />
              <Field label="Room name" hint="optional" maxLength={60} placeholder="Friday film night" {...bind("name")} />
              <Field label="Password" hint="optional" type="password" maxLength={128} autoComplete="new-password" {...bind("password")} />
              <Seating value={form.max_viewers} onPick={(max_viewers) => setForm({ ...form, max_viewers })} />
              <button className="btn-main w-full !h-13" disabled={busy}>{busy ? "Opening…" : "Open the room"}</button>
              {error ? <ErrorText>{error}</ErrorText> : <p className="text-sm text-dim text-pretty">{file ? "You’ll get a link to send to your friends." : "You can also open the room first and choose a film inside."}</p>}
            </div>
          </form>
        )}
      </main>
    </div>
  );
}

// Pick how many friends fit by pointing at the last seat.
function Seating({ value, onPick }) {
  const [over, setOver] = useState(0), shown = over || value;
  return (
    <div>
      <p id="seats" className="mb-2 text-sm font-medium">Seats for friends <span className="font-normal text-dim"><NumberFlow value={shown} /></span></p>
      <div role="group" aria-labelledby="seats" className="grid grid-cols-8 -mx-1" onPointerLeave={() => setOver(0)}>
        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <button type="button" key={n} aria-pressed={value === n} aria-label={`${n} ${n === 1 ? "seat" : "seats"}`} onPointerEnter={(e) => e.pointerType === "mouse" && setOver(n)} onClick={() => onPick(n)}
          className={`grid place-items-center h-11 rounded-[8px] transition-colors duration-150 ${n <= shown ? "text-accent" : "text-white/25"}`}><Icon name="seat" size={28} /></button>)}
      </div>
    </div>
  );
}
