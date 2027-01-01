"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { handOver } from "@/lib/handoff";
import { loadName, saveName, saveSeat } from "@/lib/identity";
import { ACCEPT, canHost, checkFile, formatSize, formatTime } from "@/lib/media";
import { ErrorText, Field, Glow, Icon, Logo } from "./ui";

export default function Landing() {
  const router = useRouter();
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
  useEffect(() => { setHosting(canHost()); setForm((f) => ({ ...f, display_name: loadName() })); }, []);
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
      handOver(file);
      router.push(`/r/${seat.code}`);
    } catch (err) { setError(err.message); setBusy(false); }
  }

  const drop = hosting && {
    onDragOver: (e) => { e.preventDefault(); setDragging(true); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); },
    onDrop: (e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files); },
  };

  return (
    <div {...drop} className="relative overflow-clip">
      <header className="relative z-10 mx-auto max-w-6xl px-5 h-20 flex items-center justify-between gap-6"><Logo /><JoinByCode /></header>
      <main className="mx-auto max-w-6xl px-5 pt-2 pb-16">
        <div className="relative">
          <div className="spill absolute -inset-x-[24%] -top-[18%] -bottom-16"><Glow video={video} idle strength={0.85} /></div>
          <section className={`relative rounded-[6px] overflow-hidden bg-[#07080c] min-h-[420px] lg:min-h-0 lg:aspect-[2.1] flex flex-col justify-end transition-shadow duration-300 ${dragging ? "shadow-[inset_0_0_0_3px_#fff]" : ""}`}>
            <video ref={video} muted loop playsInline className={`absolute inset-0 size-full object-cover transition-opacity duration-700 ${file ? "opacity-100" : "opacity-0"}`}
              onLoadedMetadata={(e) => { const v = e.target; setAbout([formatTime(v.duration), v.videoHeight && `${v.videoWidth}×${v.videoHeight}`, formatSize(file.size)].filter(Boolean).join("   ")); }}
              onError={() => file && setAbout("This browser can't play it as it is. The room shows you how to convert it.")} />
            {file && <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />}
            <div className="relative p-6 sm:p-10 lg:p-12">
              {file ? <>
                <h1 className="text-2xl sm:text-4xl font-semibold break-words line-clamp-2">{file.name}</h1>
                <p className="mt-2 text-white/75 whitespace-pre-wrap tabular-nums">{about}</p>
                <button className="btn-quiet mt-6 backdrop-blur" onClick={() => picker.current.click()}>Choose another</button>
              </> : <>
                <h1 className="text-[clamp(2.25rem,6vw,4.75rem)] leading-[1.02] font-semibold max-w-[13ch]">Your film, everyone’s screen.</h1>
                <p className="mt-5 text-lg text-white/70 max-w-[46ch] text-pretty">{hosting
                  ? "Choose a video on this computer and send friends a link. They watch it live, straight from you, with nothing uploaded."
                  : "Open this page in Chrome or Edge on a computer to play your own films. On this device you can join a friend's room with their code."}</p>
                {hosting && <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                  <button className="btn-main !h-12 !px-5" onClick={() => picker.current.click()}>Choose a film</button>
                  <span className="text-white/60 hidden sm:block">or drop it anywhere on this page</span>
                </div>}
              </>}
            </div>
            <input ref={picker} type="file" accept={ACCEPT} className="hidden" aria-label="Choose a video or audio file" onChange={(e) => { choose(e.target.files); e.target.value = ""; }} />
          </section>

          {hosting && (
            <form onSubmit={submit} className="relative mt-4 rounded-[6px] bg-bg/80 backdrop-blur-xl p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-end gap-4">
                <div className="sm:w-64"><Field inputRef={nameField} label="Your name" required maxLength={32} autoComplete="nickname" {...bind("display_name")} /></div>
                <div className="flex-1" />
                <button className="btn-main" disabled={busy}>{busy ? "Creating…" : "Create room"}</button>
              </div>
              <details className="group mt-3">
                <summary className="inline-flex items-center gap-1.5 text-sm text-dim hover:text-ink transition-colors duration-200">Room options
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="transition-transform duration-200 group-open:rotate-180"><path d="m2.500 4.500 3.500 3.500 3.500-3.500" fill="none" stroke="currentColor" strokeWidth="1.600" /></svg></summary>
                <div className="grid sm:grid-cols-3 gap-4 pt-4">
                  <Field label="Room name" maxLength={60} placeholder="Friday film night" {...bind("name")} />
                  <Field label="Password" type="password" maxLength={128} autoComplete="new-password" {...bind("password")} />
                  <div><p id="seats" className="mb-1.5 text-sm font-medium">Most viewers</p>
                    <div role="group" aria-labelledby="seats" className="flex h-11 rounded-md bg-white/6 p-1">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <button type="button" key={n} aria-pressed={form.max_viewers === n} onClick={() => setForm({ ...form, max_viewers: n })}
                        className={`flex-1 rounded text-sm font-medium transition-colors duration-200 ${form.max_viewers === n ? "bg-white/18" : "text-dim hover:text-ink"}`}>{n}</button>)}
                    </div></div>
                </div>
              </details>
              {error && <div className="mt-3"><ErrorText>{error}</ErrorText></div>}
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

function JoinByCode() {
  const router = useRouter();
  const [error, setError] = useState("");
  function submit(e) {
    e.preventDefault();
    const text = new FormData(e.currentTarget).get("code").trim().toLowerCase();
    const code = text.match(/\/r\/([a-z0-9]+)/)?.[1] ?? text.replace(/[\s-]/g, "");
    if (!/^[a-z0-9]{8}$/.test(code)) return setError("Room codes have 8 letters and numbers.");
    router.push(`/r/${code}`);
  }
  return (
    <form onSubmit={submit} className="relative flex gap-1.5">
      <input name="code" aria-label="Room code or link" placeholder="Room code or link" className="field !h-10 !text-sm w-40 sm:w-52" required
        autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={() => setError("")} />
      <button className="btn-quiet !h-10 !text-sm">Join</button>
      {error && <p role="alert" className="absolute right-0 top-12 text-sm text-bad whitespace-nowrap">{error}</p>}
    </form>
  );
}
