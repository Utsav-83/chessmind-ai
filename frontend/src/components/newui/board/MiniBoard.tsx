import { BOARD_THEMES, type BoardTheme } from './ChessBoard';
import { PieceSvg, type PieceKey } from './pieces';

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
              }}
            >
              {piece && <PieceSvg piece={piece as PieceKey} style={{ width: '100%', height: '100%' }} />}
            </div>
          );
        })
      )}
    </div>
  );
}


