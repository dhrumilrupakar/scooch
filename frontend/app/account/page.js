import Account from "@/components/Account";
import { SignedIn } from "@/components/SignIn";

export const metadata = { title: "Your account | Scooch" };
export default function Page() { return <SignedIn><Account /></SignedIn>; }
