"use client";
import { cva } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

// shadcn/ui's button wearing our own two styles, so the whole site has one set of buttons.
const buttonVariants = cva("", {
  variants: { variant: { default: "btn-main", outline: "btn-quiet", secondary: "btn-quiet" }, size: { default: "", sm: "!h-9 !px-3 text-sm" } },
  defaultVariants: { variant: "default", size: "default" },
});
function Button({ className, variant, size, asChild = false, ...props }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
export { Button, buttonVariants };
