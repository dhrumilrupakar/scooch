"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function JoinByCode() {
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
    <form onSubmit={submit} className="relative flex flex-1 sm:flex-none gap-2">
      <input name="code" aria-label="Room code or link" placeholder="Room code or link" className="field sm:!w-60" required
        aria-describedby={error ? "code-problem" : undefined} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={() => setError("")} />
      <button className="btn-quiet">Join</button>
      {error && <p id="code-problem" role="alert" className="absolute left-0 bottom-full mb-1.5 rounded-[8px] bg-raised px-3 py-1.5 text-sm text-bad whitespace-nowrap">{error}</p>}
    </form>
  );
}
