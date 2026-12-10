import { ReactNode } from 'react';

type BadgeTone = 'neutral' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'accent';

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'bg-raised text-muted border-line',
  best: 'bg-move-best/15 text-move-best border-move-best/40',
  good: 'bg-move-good/15 text-move-good border-move-good/40',
  inaccuracy: 'bg-move-inaccuracy/15 text-move-inaccuracy border-move-inaccuracy/40',
  mistake: 'bg-move-mistake/15 text-move-mistake border-move-mistake/40',
  blunder: 'bg-move-blunder/15 text-move-blunder border-move-blunder/40',
  accent: 'bg-accent/15 text-accent border-accent/40',
};

interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}

export function Badge({ children, tone = 'neutral', className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${toneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
