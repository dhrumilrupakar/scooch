import RoomGate from "@/components/RoomGate";

export const metadata = { title: "Your room | Scooch", robots: { index: false } };

export default async function Page({ params }) {
  const { code } = await params;
  return <RoomGate code={code.toLowerCase()} />;
}
