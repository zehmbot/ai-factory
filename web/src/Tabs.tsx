import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export type Tab = { name: string; content: ReactNode };

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

/** Shows one part at a time, so a long text fits on the screen. */
export function Tabs({ label, tabs }: { label: string; tabs: Tab[] }) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState('');
  const open = tabs.find((tab) => tab.name === chosen) ?? tabs[0]!;

  function moveWithArrows(event: KeyboardEvent) {
    const step = STEPS[event.key];
    if (!step) return;
    const next = (tabs.indexOf(open) + step + tabs.length) % tabs.length;
    setChosen(tabs[next]!.name);
    list.current?.querySelectorAll('button')[next]?.focus();
  }

  return (
    <div className="tabs">
      <div ref={list} role="tablist" tabIndex={-1} aria-label={label} onKeyDown={moveWithArrows}>
        {tabs.map(({ name }) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`${id}-${name}`}
            aria-selected={name === open.name}
            aria-controls={`${id}-content`}
            tabIndex={name === open.name ? 0 : -1}
            onClick={() => setChosen(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {/* The key starts every part at its top. */}
      <div
        key={open.name}
        className="scroller"
        role="tabpanel"
        id={`${id}-content`}
        aria-labelledby={`${id}-${open.name}`}
        tabIndex={-1}
      >
        {open.content}
      </div>
    </div>
  );
}
