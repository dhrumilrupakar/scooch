"use client";
import { Accordion, AccordionContent, AccordionHeader, AccordionItem, AccordionTrigger } from "./animate-ui/accordion";
import { Icon } from "./base";

export function GoodToKnow({ items }) {
  return (
    <section className="mx-auto max-w-[86rem] px-5 sm:px-10 py-16 sm:py-28 grid lg:grid-cols-[1fr_1.7fr] gap-x-12 gap-y-6">
      <h2 className={"display text-5xl sm:text-6xl"}>Good to know</h2>
      <Accordion type="single" collapsible>
        {items.map(([title, text]) => (
          <AccordionItem key={title} value={title} className="border-b border-line">
            <AccordionHeader><AccordionTrigger className="group flex w-full items-center justify-between gap-6 py-5 text-left text-lg font-medium">{title}
              <span className="text-dim transition-transform duration-200 group-data-[state=open]:rotate-180"><Icon name="down" size={20} /></span></AccordionTrigger></AccordionHeader>
            <AccordionContent><p className="pb-6 text-dim max-w-[65ch] leading-relaxed text-pretty">{text}</p></AccordionContent>
          </AccordionItem>))}
      </Accordion>
    </section>
  );
}
