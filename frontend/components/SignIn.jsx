"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { deleteAccount, refreshAccount, signOut, useAccount } from "@/lib/account";
import { Confirm, ErrorText, Initial, Menu } from "./base";
import { Loading, Scene } from "./Places";

const PROBLEMS = {
  email: "That account uses an email address from somewhere else. Sign in with a Gmail, Google Workspace or Yahoo address.",
  cancelled: "Sign-in was cancelled.",
  expired: "That took too long, or cookies are blocked. Try again.",
  failed: "Sign-in didn't work. Try again in a moment.",
  blocked: "This account has been blocked.",
};

// Shows its children to people with an account, and the way to get one to everyone else.
export function SignedIn({ children }) {
  const account = useAccount(), here = usePathname(), app = here === "/music" ? "music" : "movies";
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const why = new URLSearchParams(location.search).get("signin");
    if (!why) return;
    setProblem(PROBLEMS[why] || PROBLEMS.failed);
    history.replaceState(null, "", location.pathname);
  }, []);
  if (account.loading) return <Loading />;
  if (account.error) return <Scene title="Can’t reach the site’s server"><p className="text-dim">{account.error.message}</p><button className="btn-main" onClick={refreshAccount}>Try again</button></Scene>;
  if (!account.required || account.user) return children;
  return (
    <Scene title="Sign in to come in" app={app}>
      <p className="text-dim text-pretty">Use an account you already have. We only see your name and email address.</p>
      <ErrorText>{problem}</ErrorText>
      <div className="space-y-2.5">{account.providers.map((p, i) => (
        <a key={p.id} className={`${i ? "btn-quiet" : "btn-main"} w-full`} href={`/api/auth/${p.id}/start?next=${encodeURIComponent(here)}`}>Continue with {p.label}</a>))}</div>
      <p className="text-sm text-dim"><a href="/privacy" className="underline underline-offset-4 hover:text-ink">What we keep, and how to delete it</a></p>
    </Scene>
  );
}

export function AccountMenu() {
  const { user } = useAccount();
  const [error, setError] = useState(""), [deleting, setDeleting] = useState(false);
  if (!user) return null;
  return <>
    <Menu label="Your account" side="bottom" className="w-72 p-4 space-y-3" triggerClass="rounded-full transition hover:opacity-80" trigger={<Initial name={user.name} className="size-11 glass !text-base" />}>
      <p className="break-words"><span className="font-semibold">{user.name}</span><span className="block text-sm text-dim">{user.email}</span></p>
      <ErrorText>{error}</ErrorText>
      {user.admin && <a className="btn-quiet w-full" href="/admin">Admin</a>}
      <button className="btn-quiet w-full" onClick={() => { setError(""); signOut().catch((e) => setError(e.message)); }}>Sign out</button>
      <button className="w-full h-10 text-sm text-dim hover:text-bad" onClick={() => setDeleting(true)}>Delete my account</button>
    </Menu>
    <Confirm open={deleting} onOpenChange={setDeleting} title="Delete your account?" action="Delete account" onConfirm={deleteAccount}>Your name and email are removed straight away. You can sign up again whenever you like.</Confirm>
  </>;
}

export function SiteNotice() {
  const { site } = useAccount();
  return site?.notice ? <p role="status" className="relative z-30 text-[#07100f] [background:var(--aurora)] px-5 py-2.5 text-sm font-medium text-center">{site.notice}</p> : null;
}

// Stands in for an app's start page while an admin has it switched off.
export function OpenApp({ kind, children }) {
  const { site } = useAccount();
  if (site?.[kind] !== false) return children;
  return <Scene title={`${kind === "music" ? "OpenGarage" : "Scooch"} is taking a break`} app={kind === "music" ? "music" : "movies"}><p className="text-dim">{site.notice || "It will be back soon."} Rooms that are already open still work.</p><a className="btn-main" href="/">Back to start</a></Scene>;
}
