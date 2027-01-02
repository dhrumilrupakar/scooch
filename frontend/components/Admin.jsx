"use client";
import { useEffect, useState } from "react";
import { Tabs, TabsContent, TabsHighlight, TabsHighlightItem, TabsList, TabsTrigger } from "./animate-ui/tabs";
import { Controls } from "./admin/Controls";
import { Overview } from "./admin/Overview";
import { People } from "./admin/People";
import { Rooms } from "./admin/Rooms";
import { System } from "./admin/System";
import { Logo } from "./base";
import { Light } from "./Light";
import { Notices } from "./Providers";

const TABS = [["overview", "Overview", Overview], ["rooms", "Rooms", Rooms], ["people", "People", People], ["controls", "Controls", Controls], ["system", "System", System]];

export default function Admin() {
  const [tab, setTab] = useState(null);
  useEffect(() => {
    document.title = "Admin";
    const read = () => { const id = location.hash.slice(1); setTab(TABS.some(([t]) => t === id) ? id : "overview"); };
    read(); addEventListener("hashchange", read); return () => removeEventListener("hashchange", read);
  }, []);
  const go = (id) => { history.replaceState(null, "", `#${id}`); setTab(id); scrollTo(0, 0); };
  if (!tab) return null;
  return (
    <div data-app="movies" className="relative min-h-dvh overflow-clip">
      <Light split glow={0.45} className="!fixed !h-dvh [mask-image:linear-gradient(#000,transparent_85%)]" />
      <Tabs value={tab} onValueChange={go} className="relative mx-auto max-w-[82rem] px-4 sm:px-8 pb-24">
        <header className="sticky top-3 z-30 mt-3 glass-deep rounded-[20px] lg:rounded-full pl-6 pr-2 py-2 max-lg:px-3 max-lg:pt-4 max-lg:pb-3 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Logo /><span className="text-dim -ml-3">Admin</span>
          <div className="max-lg:w-full lg:ml-auto overflow-x-auto"><TabsHighlight className="absolute inset-0 rounded-full bg-white/18"><TabsList className="flex rounded-full bg-black/30 p-1 min-w-max max-lg:w-full">
            {TABS.map(([id, label]) => (
              <TabsHighlightItem key={id} value={id} className="flex-1"><TabsTrigger value={id} className="relative z-10 w-full h-10 px-2 min-[420px]:px-3.5 sm:px-5 rounded-full text-sm font-medium whitespace-nowrap text-dim transition-colors data-[state=active]:text-ink">{label}</TabsTrigger></TabsHighlightItem>))}
          </TabsList></TabsHighlight></div>
        </header>
        {TABS.map(([id, , Page]) => <TabsContent key={id} value={id} transition={{ duration: 0.15 }} className="pt-6">{tab === id && <Page go={go} />}</TabsContent>)}
      </Tabs>
      <Notices />
    </div>
  );
}
