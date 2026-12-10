"use client";
import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, Square } from 'chess.js';

export type BoardTheme = 'brown' | 'green' | 'blue' | 'grey';

export const BOARD_THEMES: Record<BoardTheme, { light: string; dark: string }> = {
  brown: { light: '#F0D9B5', dark: '#B58863' },
  green: { light: '#EEEED2', dark: '#769656' },
  blue: { light: '#DEE3E6', dark: '#8CA2AD' },
  grey: { light: '#E0E0E0', dark: '#9E9E9E' },
};

const LAST_MOVE_HIGHLIGHT = 'rgba(155,199,0,0.41)';
const SELECTED_HIGHLIGHT = 'rgba(20,85,30,0.5)';
const DEST_DOT = 'rgba(20,85,30,0.5)';

export interface ChessBoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  viewOnly?: boolean;
  theme?: BoardTheme;
  lastMove?: { from: string; to: string } | null;
  bestMoveArrow?: { from: string; to: string } | null;
  showBestMoveArrow?: boolean;
  onMove?: (from: string, to: string, promotion?: string) => void;
  coordinates?: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function parseFenBoard(fen: string): (string | null)[][] {
  const rows = fen.split(' ')[0].split('/').map((row) => {
    const cells: (string | null)[] = [];
    for (const ch of row) {
      if (/\d/.test(ch)) {
        for (let i = 0; i < Number(ch); i++) cells.push(null);
      } else {
        cells.push(ch);
      }
    }
    return cells;
  });
  return rows;
}

function pieceGlyph(piece: string): string {
  const map: Record<string, string> = {
    p: '\u265F', n: '\u265E', b: '\u265D', r: '\u265C', q: '\u265B', k: '\u265A',
  };
  const glyph = map[piece.toLowerCase()];
  // White pieces: outline via text stroke effect using filled glyph with color
  return glyph;
}

export function ChessBoard({
  fen,
  orientation = 'white',
  viewOnly = false,
  theme = 'brown',
  lastMove,
  bestMoveArrow,
  showBestMoveArrow = false,
  onMove,
  coordinates = true,
}: ChessBoardProps) {
  const colors = BOARD_THEMES[theme];
  const [selected, setSelected] = useState<Square | null>(null);
  const [legalTargets, setLegalTargets] = useState<Square[]>([]);
  const [dragFrom, setDragFrom] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  useEffect(() => {
    setSelected(null);
    setLegalTargets([]);
    setDragFrom(null);
  }, [fen]);

  const ranks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === 'white' ? FILES : [...FILES].reverse();

  const rows = parseFenBoard(fen);
  // rows[0] is rank 8

  const isLightSquare = (fileIdx: number, rank: number) => (fileIdx + rank) % 2 === 1;

  const getSquare = (fileIdx: number, rank: number): Square =>
    `${files[fileIdx]}${rank}` as Square;

  const trySelect = (sq: Square) => {
    if (viewOnly || !onMove) return;
    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn()) {
      setSelected(sq);
      setLegalTargets(chess.moves({ square: sq, verbose: true }).map((m) => m.to));
    } else if (selected && legalTargets.includes(sq)) {
      attemptMove(selected, sq);
    } else {
      setSelected(null);
      setLegalTargets([]);
    }
  };

  const attemptMove = (from: Square, to: Square) => {
    const moves = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (moves.length === 0) return;
    if (moves.some((m) => m.promotion)) {
      setPromotion({ from, to });
      setSelected(null);
      setLegalTargets([]);
      return;
    }
    onMove?.(from, to);
    setSelected(null);
    setLegalTargets([]);
  };

  const handleDrop = (sq: Square) => {
    if (dragFrom && dragFrom !== sq) attemptMove(dragFrom, sq);
    setDragFrom(null);
  };

  const checkSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === turn) return cell.square;
      }
    }
    return null;
  }, [chess]);

  const arrow = showBestMoveArrow && bestMoveArrow ? bestMoveArrow : null;

  return (
    <div className="relative select-none" style={{ aspectRatio: '1 / 1' }} ref={boardRef}>
      <div className="grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-[6px] shadow-lg">
        {ranks.map((rank) =>
          files.map((file, fIdx) => {
            const sq = getSquare(fIdx, rank);
            const piece = rows[8 - rank]?.[fIdx] ?? null;
            const isLight = isLightSquare(fIdx, rank);
            const isLastMove = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isSelected = selected === sq;
            const isLegal = legalTargets.includes(sq);
            const isCapture = isLegal && (chess.get(sq) !== null);
            const isCheck = checkSquare === sq;
            const dragging = dragFrom === sq;

            return (
              <div
                key={sq}
                data-square={sq}
                onClick={() => trySelect(sq)}
                onDragStart={(e) => {
                  if (viewOnly || !onMove) return;
                  const p = chess.get(sq);
                  if (p && p.color === chess.turn()) {
                    setDragFrom(sq);
                    e.dataTransfer.effectAllowed = 'move';
                  } else {
                    e.preventDefault();
                  }
                }}
                onDragOver={(e) => {
                  if (dragFrom) e.preventDefault();
                }}
                onDrop={() => handleDrop(sq)}
                onDragEnd={() => setDragFrom(null)}
                draggable={!viewOnly && !!onMove && !!chess.get(sq) && chess.get(sq)?.color === chess.turn()}
                className={`relative flex items-center justify-center ${dragging ? 'opacity-40' : ''}`}
                style={{
                  background: isLight ? colors.light : colors.dark,
                  ...(isLastMove ? { boxShadow: `inset 0 0 0 100px ${LAST_MOVE_HIGHLIGHT}` } : {}),
                  ...(isSelected ? { boxShadow: `inset 0 0 0 100px ${SELECTED_HIGHLIGHT}` } : {}),
                }}
              >
                {isCheck && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(255,60,60,0.9) 0%, rgba(255,60,60,0.5) 45%, transparent 75%)',
                    }}
                  />
                )}
                {piece && (
                  <span
                    className="pointer-events-none flex h-full w-full items-center justify-center leading-none"
                    style={{
                      fontSize: 'min(9vw, 5.2rem)',
                      color: piece === piece.toUpperCase() ? '#FFFFFF' : '#000000',
                      textShadow:
                        piece === piece.toUpperCase()
                          ? '0 0 2px #000, 0 0 1px #000, -1px -1px 0 rgba(0,0,0,0.4), 1px -1px 0 rgba(0,0,0,0.4), -1px 1px 0 rgba(0,0,0,0.4), 1px 1px 0 rgba(0,0,0,0.4)'
                          : '0 0 1px rgba(255,255,255,0.3)',
                    }}
                  >
                    {pieceGlyph(piece)}
                  </span>
                )}
                {isLegal && !isCapture && (
                  <div
                    className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                    style={{ width: '30%', height: '30%', background: DEST_DOT }}
                  />
                )}
                {isLegal && isCapture && (
                  <div
                    className="pointer-events-none absolute inset-[6%] rounded-full"
                    style={{ border: '6px solid ' + DEST_DOT }}
                  />
                )}
                {coordinates && file === 'h' && (
                  <span
                    className="pointer-events-none absolute right-0.5 top-0 text-[9px] font-bold sm:text-[11px]"
                    style={{ color: isLight ? colors.dark : colors.light }}
                  >
                    {rank}
                  </span>
                )}
                {coordinates && rank === 1 && (
                  <span
                    className="pointer-events-none absolute bottom-0 left-0.5 text-[9px] font-bold sm:text-[11px]"
                    style={{ color: isLight ? colors.dark : colors.light }}
                  >
                    {file}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>

      {arrow && <ArrowOverlay from={arrow.from} to={arrow.to} orientation={orientation} />}

      {promotion && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60">
          <div className="flex flex-col gap-1 rounded-card bg-card p-2">
            {['q', 'r', 'n', 'b'].map((p) => (
              <button
                key={p}
                onClick={() => {
                  onMove?.(promotion.from, promotion.to, p);
                  setPromotion(null);
                }}
                className="rounded-sm p-2 text-4xl leading-none hover:bg-hoverbg"
              >
                {pieceGlyph(p)}
              </button>
            ))}
            <button
              onClick={() => setPromotion(null)}
              className="rounded-sm p-1 text-xs text-muted hover:text-primary"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ArrowOverlay({
  from,
  to,
  orientation,
}: {
  from: string;
  to: string;
  orientation: 'white' | 'black';
}) {
  const squareToXY = (sq: string) => {
    const file = FILES.indexOf(sq[0]);
    const rank = Number(sq[1]);
    const x = orientation === 'white' ? file : 7 - file;
    const y = orientation === 'white' ? 8 - rank : rank - 1;
    return { x: x * 12.5 + 6.25, y: y * 12.5 + 6.25 };
  };
  const a = squareToXY(from);
  const b = squareToXY(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  const ux = dx / len;
  const uy = dy / len;
  const start = { x: a.x + ux * 5, y: a.y + uy * 5 };
  const end = { x: b.x - ux * 5, y: b.y - uy * 5 };

  return (
    <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full">
      <defs>
        <marker id="arrowhead" markerWidth="4" markerHeight="3" refX="2" refY="1.5" orient="auto">
          <polygon points="0 0, 4 1.5, 0 3" fill="#81B64C" />
        </marker>
      </defs>
      <line
        x1={start.x}
        y1={start.y}
        x2={end.x}
        y2={end.y}
        stroke="#81B64C"
        strokeWidth={3.5}
        markerEnd="url(#arrowhead)"
        opacity={0.8}
      />
    </svg>
  );
}
