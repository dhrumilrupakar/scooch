"use client";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { TooltipProvider } from "./ui/tooltip";

export const Providers = ({ children }) => (
  <MotionConfig reducedMotion="user"><TooltipProvider delayDuration={350}>{children}</TooltipProvider></MotionConfig>
);

// One per page, inside the page's own colors. In rooms it sits inside the part that goes full screen.
export const Notices = (props) => (
  <Toaster theme="dark" position="top-center" gap={8} visibleToasts={3} toastOptions={{ unstyled: true, classNames: {
    toast: "flex w-[min(92vw,22rem)] items-center gap-3 glass-deep toast rounded-[22px] px-4.5 py-3.5 text-sm text-ink",
    content: "min-w-0 flex-1", title: "font-medium text-pretty break-words", description: "mt-0.5 text-dim line-clamp-2 break-words", icon: "shrink-0",
    actionButton: "shrink-0 rounded-full bg-white/14 px-3.5 h-8 font-medium hover:bg-white/20", closeButton: "hidden" } }} {...props} />
);
