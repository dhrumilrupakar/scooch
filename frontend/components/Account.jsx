"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { deleteAccount, recheckAccount, signOut, useAccount } from "@/lib/account";
import { api } from "@/lib/api";
import { ago } from "@/lib/utils";
import { Confirm, ErrorText, Initial, Logo, Spinner } from "./base";
import { Foot } from "./Foot";
import { Light } from "./Light";
import { Notices } from "./Providers";

const COMPANY = { google: "Google", yahoo: "Yahoo" };

// Who you are here, and every browser that is signed in as you.
export default function Account() {
  const { user } = useAccount();
  const [data, setData] = useState(null), [error, setError] = useState(""), [asking, setAsking] = useState(null), [busy, setBusy] = useState("");
  const load = useCallback(() => api("/auth/sessions").then((d) => { setData(d); setError(""); }, (e) => { setError(e.message); if (e.status === 401) recheckAccount(); }), []);
  useEffect(() => { load(); }, [load]);
  if (!user) return <div className="min-h-dvh grid place-content-center gap-4 text-center"><p>Sign-in is switched off here, so there is no account to show.</p><a className="btn-main mx-auto" href="/">Back to start</a></div>;

  async function end(session) {
    setBusy(session.id);
    try { await api(`/auth/sessions/${session.id}`, { method: "DELETE" }); toast.success(`${session.device} is signed out`); await load(); }
    catch (e) { toast.error(e.message); }
    setBusy("");
  }
  const others = data?.sessions.filter((s) => !s.this) ?? [];
  return (
    <div data-app="movies" className="relative min-h-dvh flex flex-col overflow-clip">
      <Light glow={0.55} className="!h-dvh [mask-image:linear-gradient(#000,transparent_85%)]" />
      <div className="relative mx-auto w-full max-w-3xl flex-1 px-5">
        <header className="h-20 flex items-center"><Logo /></header>
        <main className="pt-8 pb-16">
          <div className="flex flex-wrap items-center gap-5">
            <Initial name={user.name} className="size-16 glass !text-2xl" />
            <div className="min-w-0 flex-1 basis-56"><h1 className="display text-4xl sm:text-5xl break-words">{user.name}</h1><p className="mt-1.5 text-ink/80 break-words">{user.email}, from {COMPANY[user.provider]}</p></div>
            <button className="btn-quiet" onClick={() => signOut().catch((e) => toast.error(e.message))}>Sign out</button>
          </div>

          <section aria-labelledby="devices" className="glass-deep mt-10 rounded-[20px] p-5 sm:p-7">
            <h2 id="devices" className="text-2xl font-normal">Where you’re signed in</h2>
            <p className="mt-1 text-dim max-w-[60ch] text-pretty">If you don’t recognise one, sign it out, then check your {COMPANY[user.provider]} account too, because that is what opens this one.</p>
            <div className="mt-3"><ErrorText>{error}</ErrorText></div>
            {!data && !error && <Spinner />}
            <ul className="mt-4">{data?.sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-4 border-t border-line py-4">
                <div className="min-w-0 flex-1"><p className="font-medium">{s.device}</p>
                  <p className="text-sm text-dim">{s.this ? "This device" : `Last used ${ago(data.now - s.last_used)}`}, signed in {ago(data.now - s.signed_in)}</p></div>
                {s.this ? <span className="flex items-center gap-2 text-sm"><span className="size-2 rounded-full bg-good" aria-hidden="true" />In use</span>
                  : <button className="btn-quiet !h-10 !px-4 text-sm" aria-label={`Sign out ${s.device}`} disabled={busy === s.id} onClick={() => end(s)}>Sign out</button>}
              </li>))}</ul>
            {others.length > 0 && <div className="border-t border-line pt-5"><button className="btn-main" onClick={() => setAsking("others")}>Sign out everywhere else</button></div>}
          </section>

          <section aria-labelledby="leave" className="mt-10 flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
            <div className="max-w-[46ch]"><h2 id="leave" className="text-xl font-normal">Delete your account</h2><p className="mt-1 text-dim text-pretty">Your name, email and list of devices are removed straight away.</p></div>
            <button className="btn-quiet text-bad" onClick={() => setAsking("delete")}>Delete my account</button>
          </section>
        </main>
        <footer className="border-t border-line py-6"><Foot /></footer>
      </div>
      <Confirm open={asking === "others"} onOpenChange={(o) => !o && setAsking(null)} title="Sign out everywhere else?" action="Sign out the others" onConfirm={async () => { await api("/auth/sessions", { method: "DELETE" }); toast.success("Only this device is signed in now"); await load(); }}>Every other browser has to sign in again. A room that is open on one of them stays open until they leave it.</Confirm>
      <Confirm open={asking === "delete"} onOpenChange={(o) => !o && setAsking(null)} title="Delete your account?" action="Delete account" onConfirm={deleteAccount}>Your name and email are removed straight away. You can sign up again whenever you like.</Confirm>
      <Notices />
    </div>
  );
}
