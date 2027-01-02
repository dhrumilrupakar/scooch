"use client";
import { useEffect, useState } from "react";
import { deleteAccount, refreshAccount, signOut, useAccount } from "@/lib/account";
import { Centered, ErrorText, Menu, Spinner } from "./ui";

const PROBLEMS = {
  email: "That account uses an email address from somewhere else. Sign in with a Gmail, Google Workspace or Yahoo address.",
  cancelled: "Sign-in was cancelled.",
  expired: "That took too long, or cookies are blocked. Try again.",
  failed: "Sign-in didn't work. Try again in a moment.",
  blocked: "This account has been blocked.",
};

// Shows its children to people with an account, and the way to get one to everyone else.
export function SignedIn({ children }) {
  const account = useAccount();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const why = new URLSearchParams(location.search).get("signin");
    if (!why) return;
    setProblem(PROBLEMS[why] || PROBLEMS.failed);
    history.replaceState(null, "", location.pathname);
  }, []);
  if (account.loading) return <Centered title="One moment…"><Spinner /></Centered>;
  if (account.error) return <Centered title="Can’t reach the site’s server"><p className="text-dim">{account.error.message}</p><button className="btn-main" onClick={refreshAccount}>Try again</button></Centered>;
  if (!account.required || account.user) return children;
  return (
    <Centered title="Sign in to come in">
      <p className="text-dim text-pretty">Use an account you already have. We only see your name and email address.</p>
      <ErrorText>{problem}</ErrorText>
      <div className="space-y-2.5">{account.providers.map((p, i) => (
        <a key={p.id} className={`${i ? "btn-quiet" : "btn-main"} w-full`} href={`/api/auth/${p.id}/start?next=${encodeURIComponent(location.pathname)}`}>Continue with {p.label}</a>))}</div>
      <p className="text-sm text-dim"><a href="/privacy" className="underline underline-offset-4 hover:text-ink">What we keep, and how to delete it</a></p>
    </Centered>
  );
}

export function AccountMenu() {
  const { user } = useAccount();
  const [error, setError] = useState("");
  if (!user) return null;
  const run = (work) => () => { setError(""); work().catch((e) => setError(e.message)); };
  return (
    <Menu label="Your account" className="right-0 top-12 w-72 !p-4 space-y-3"
      trigger={<span className="grid place-items-center size-8 rounded-full bg-white/12 font-semibold" aria-hidden="true">{[...user.name][0]?.toUpperCase()}</span>}>
      <p className="break-words"><span className="font-semibold">{user.name}</span><span className="block text-sm text-dim">{user.email}</span></p>
      <ErrorText>{error}</ErrorText>
      {user.admin && <a className="btn-quiet w-full !h-10 text-sm" href="/admin">Admin</a>}
      <button className="btn-quiet w-full !h-10 text-sm" onClick={run(signOut)}>Sign out</button>
      <button className="w-full text-sm text-dim hover:text-bad" onClick={() => confirm("Delete your account? This can't be undone.") && run(deleteAccount)()}>Delete my account</button>
    </Menu>
  );
}
