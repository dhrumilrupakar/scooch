'use client';
// From Animate UI (see LICENSE.md here), converted to JavaScript. Left out: the part that animates height.
import * as React from 'react';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { motion, AnimatePresence, } from 'motion/react';
import { Highlight, HighlightItem, } from './highlight';
import { getStrictContext } from './get-strict-context';
import { useControlledState } from './use-controlled-state';
const [TabsProvider, useTabs] = getStrictContext('TabsContext');
function Tabs(props) {
    const [value, setValue] = useControlledState({
        value: props.value,
        defaultValue: props.defaultValue,
        onChange: props.onValueChange,
    });
    return (<TabsProvider value={{ value, setValue }}>
      <TabsPrimitive.Root data-slot="tabs" {...props} onValueChange={setValue}/>
    </TabsProvider>);
}
function TabsHighlight({ transition = { type: 'spring', stiffness: 200, damping: 25 }, ...props }) {
    const { value } = useTabs();
    return (<Highlight data-slot="tabs-highlight" controlledItems value={value} transition={transition} click={false} {...props}/>);
}
function TabsList(props) {
    return <TabsPrimitive.List data-slot="tabs-list" {...props}/>;
}
function TabsHighlightItem(props) {
    return <HighlightItem data-slot="tabs-highlight-item" {...props}/>;
}
function TabsTrigger(props) {
    return <TabsPrimitive.Trigger data-slot="tabs-trigger" {...props}/>;
}
function TabsContent({ value, forceMount, transition = { duration: 0.5, ease: 'easeInOut' }, ...props }) {
    return (<AnimatePresence mode="wait">
      <TabsPrimitive.Content asChild forceMount={forceMount} value={value}>
        <motion.div data-slot="tabs-content" layout layoutDependency={value} initial={{ opacity: 0, filter: 'blur(4px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} exit={{ opacity: 0, filter: 'blur(4px)' }} transition={transition} {...props}/>
      </TabsPrimitive.Content>
    </AnimatePresence>);
}
export { Tabs, TabsHighlight, TabsHighlightItem, TabsList, TabsTrigger, TabsContent, };
