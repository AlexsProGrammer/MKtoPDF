import React, { useRef } from 'react';
import clsx from 'clsx';

interface TabsProps<T extends string> {
  /** Name of the list for screen readers. */
  label: string;
  tabs: { id: T; content: React.ReactNode }[];
  selected: T;
  onSelect: (id: T) => void;
  className?: string;
  tabClassName: (selected: boolean) => string;
  /** Set when each tab shows a panel, so that they can be connected. */
  idBase?: string;
}

export const tabIds = (idBase: string, id: string) => ({ tab: `${idBase}-tab-${id}`, panel: `${idBase}-panel` });

/** A list of tabs. `Tab` reaches the selected one, and the arrow keys move between them. */
export function Tabs<T extends string>({ label, tabs, selected, onSelect, className, tabClassName, idBase }: TabsProps<T>) {
  const list = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const current = tabs.findIndex((tab) => tab.id === selected);
    const next = {
      ArrowRight: (current + 1) % tabs.length,
      ArrowLeft: (current - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onSelect(tabs[next].id);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown} className={className}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === selected}
          tabIndex={tab.id === selected ? 0 : -1}
          {...(idBase && { id: tabIds(idBase, tab.id).tab, 'aria-controls': tabIds(idBase, tab.id).panel })}
          onClick={() => onSelect(tab.id)}
          // A tab keeps the width of its text, and a list that is too narrow scrolls.
          className={clsx('flex-shrink-0', tabClassName(tab.id === selected))}
        >
          {tab.content}
        </button>
      ))}
    </div>
  );
}
