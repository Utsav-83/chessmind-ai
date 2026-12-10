"use client";
import { useEffect, useRef } from 'react';

export interface MoveListMove {
  san: string;
  ply: number;
  classification?: string | null;
}

interface MoveListProps {
  moves: MoveListMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const CLASSIFICATION_DOT_COLORS: Record<string, string> = {
  best: 'var(--move-best)',
  good: 'var(--move-good)',
  inaccuracy: 'var(--move-inaccuracy)',
  mistake: 'var(--move-mistake)',
  blunder: 'var(--move-blunder)',
};

export function MoveList({ moves, currentPly, onSelectPly }: MoveListProps) {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [currentPly]);

  const rows: { number: number; white?: MoveListMove; black?: MoveListMove }[] = [];
  moves.forEach((m) => {
    const moveNumber = Math.floor(m.ply / 2) + 1;
    if (m.ply % 2 === 0) {
      rows.push({ number: moveNumber, white: m });
    } else {
      const last = rows[rows.length - 1];
      if (last && last.white) last.black = m;
      else rows.push({ number: moveNumber, black: m });
    }
  });

  const renderMove = (m?: MoveListMove) => {
    if (!m) return <span className="px-2 text-muted/40">…</span>;
    const isActive = m.ply === currentPly;
    const dot = m.classification ? CLASSIFICATION_DOT_COLORS[m.classification] : null;
    return (
      <button
        ref={isActive ? activeRef : undefined}
        data-ply={m.ply}
        aria-current={isActive ? 'true' : undefined}
        onClick={() => onSelectPly(m.ply)}
        className={`flex min-h-[32px] min-w-[64px] items-center gap-1.5 rounded px-2 text-sm font-medium transition-colors duration-100 ${
          isActive ? 'bg-[#3D6B9E] text-white' : 'text-primary hover:bg-hoverbg'
        }`}
      >
        {dot && (
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot }} />
        )}
        {m.san}
      </button>
    );
  };

  return (
    <div className="overflow-y-auto" data-testid="move-list">
      {rows.map((row) => (
        <div key={row.number} className="flex items-center gap-1 py-0.5 text-sm">
          <span className="w-8 shrink-0 text-right text-xs text-muted">{row.number}.</span>
          <div className="flex flex-1 gap-1">
            {renderMove(row.white)}
            {renderMove(row.black)}
          </div>
        </div>
      ))}
      {moves.length === 0 && <p className="p-4 text-sm text-muted">No moves.</p>}
    </div>
  );
}
