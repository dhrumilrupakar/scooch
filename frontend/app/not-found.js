import { Scene } from "@/components/Places";

export default function NotFound() {
  return <Scene title="There’s nothing here"><p className="text-dim">The address may be mistyped, or the page is gone.</p><a className="btn-main" href="/">Back to start</a></Scene>;
}
