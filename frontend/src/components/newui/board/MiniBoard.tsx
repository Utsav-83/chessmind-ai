import { ChessBoard, type BoardTheme } from './ChessBoard';

interface MiniBoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  theme?: BoardTheme;
  className?: string;
}

/** Static 150px preview board for dashboard tiles. */
export function MiniBoard({ fen, orientation = 'white', theme = 'brown', className = '' }: MiniBoardProps) {
  return (
    <div className={className} style={{ width: 150, maxWidth: "100%" }} aria-hidden>
      <ChessBoard fen={fen} orientation={orientation} theme={theme} viewOnly coordinates={false} />
    </div>
  );
}
