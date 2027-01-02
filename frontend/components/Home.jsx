"use client";
import { useAccount } from "@/lib/account";
import Doors from "./Doors";
import Front from "./Front";

export default function Home({ known }) {
  const { loading, user } = useAccount();
  return user || (known && loading) ? <Doors /> : <Front />;
}
