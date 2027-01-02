import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Admin from "@/components/Admin";

// Decided on the server, before anything is sent. Everyone who isn't an admin gets the ordinary "not found" page.
// The server checks every admin request again by itself, so this only hides the door; it isn't the lock.
export default async function Page() {
  const session = (await cookies()).get("scooch_session")?.value;
  if (!session) notFound();
  const site = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || "http://localhost:3000";
  let user;
  try {
    const answer = await fetch(`${site.includes("://") ? site : `https://${site}`}/api/auth/me`, { headers: { cookie: `scooch_session=${session}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    user = answer.ok ? (await answer.json()).user : null;
  } catch {}
  if (!user?.admin) notFound();
  if (!user.lately) redirect(`/api/auth/${user.provider}/start?next=/admin`);
  return <Admin />;
}
