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
    toast: "flex w-[min(92vw,22rem)] items-center gap-3 rounded-2xl bg-raised px-4 py-3 text-sm text-ink shadow-[0_12px_40px_#000000a6]",
    content: "min-w-0 flex-1", title: "font-medium text-pretty break-words", description: "mt-0.5 text-dim line-clamp-2 break-words", icon: "shrink-0",
    actionButton: "shrink-0 rounded-[8px] bg-white/12 px-3 h-8 font-medium hover:bg-white/20", closeButton: "hidden" } }} {...props} />
);
