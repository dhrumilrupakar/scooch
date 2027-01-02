import { cookies } from "next/headers";
import Home from "@/components/Home";

// Someone who was signed in last time goes straight to the two apps; everyone else meets the front page.
// The cookie is only a hint about which to draw first. Who you are is checked separately.
export default async function Page() { return <Home known={(await cookies()).has("scooch_session")} />; }
