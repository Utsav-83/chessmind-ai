"use client";
import { ReactNode, useState } from 'react';

interface TabsProps {
  tabs: { id: string; label: string; content: ReactNode }[];
  initialTab?: string;
  ariaLabel?: string;
  className?: string;
}

export function Tabs({ tabs, initialTab, ariaLabel, className = '' }: TabsProps) {
  const [active, setActive] = useState(initialTab ?? tabs[0]?.id);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];

  return (
    <div className={className}>
      <div role="tablist" aria-label={ariaLabel} className="flex gap-1 border-b border-line">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={tab.id === current?.id}
            onClick={() => setActive(tab.id)}
            className={`min-h-[44px] flex-1 rounded-t-control px-4 text-sm font-medium transition-colors duration-100
              ${tab.id === current?.id ? 'border-b-2 border-accent text-primary' : 'text-muted hover:text-primary'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="pt-4">
        {current?.content}
      </div>
    </div>
  );
}
