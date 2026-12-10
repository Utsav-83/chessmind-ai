import { BOARD_THEMES, type BoardTheme } from './ChessBoard';

interface MiniBoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  theme?: BoardTheme;
  className?: string;
}

/** Static 150px preview board for dashboard tiles. */
export function MiniBoard({ fen, orientation = 'white', theme = 'brown', className = '' }: MiniBoardProps) {
  const colors = BOARD_THEMES[theme];
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const orderedFiles = orientation === 'white' ? files : [...files].reverse();
  const rows = fen.split(' ')[0].split('/').map((row) => {
    const cells: (string | null)[] = [];
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) cells.push(null);
      else cells.push(ch);
    }
    return cells;
  });

  return (
    <div
      className={`overflow-hidden rounded-[6px] ${className}`}
      style={{ width: 150, height: 150, display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)' }}
      aria-hidden
    >
      {ranks.map((rank) =>
        orderedFiles.map((file, fIdx) => {
          const isLight = (fIdx + rank) % 2 === 1;
          const piece = rows[8 - rank]?.[fIdx] ?? null;
          return (
            <div
              key={`${file}${rank}`}
              style={{
                background: isLight ? colors.light : colors.dark,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 15,
                lineHeight: 1,
                color: piece === piece?.toUpperCase() ? '#fff' : '#000',
                textShadow: piece && piece === piece.toUpperCase()
                  ? '0 0 1px #000, 0.5px 0.5px 0 rgba(0,0,0,0.5)'
                  : 'none',
              }}
            >
              {piece && GLYPHS[piece.toLowerCase()]}
            </div>
          );
        })
      )}
    </div>
  );
}

const GLYPHS: Record<string, string> = {
  p: '\u265F', n: '\u265E', b: '\u265D', r: '\u265C', q: '\u265B', k: '\u265A',
};
