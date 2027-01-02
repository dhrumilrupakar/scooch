import Admin from "@/components/Admin";
import { SignedIn } from "@/components/SignIn";

export const metadata = { title: "Admin", robots: { index: false } };

export default function Page() { return <SignedIn><Admin /></SignedIn>; }
