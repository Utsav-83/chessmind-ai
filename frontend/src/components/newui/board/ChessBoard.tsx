"use client";
import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, Square } from 'chess.js';
import { PieceSvg, type PieceKey } from './pieces';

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
  mistakeArrow?:boolean;
  bestMoveArrow?: { from: string; to: string } | null;
  showBestMoveArrow?: boolean;
  onMove?: (from: string, to: string, promotion?: string) => void;
  coordinates?: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export function ChessBoard({
  fen,
  orientation = 'white',
  viewOnly = false,
  theme = 'brown',
  lastMove,
  mistakeArrow=false,
  bestMoveArrow,
  showBestMoveArrow = false,
  onMove,
  coordinates = true,
}: ChessBoardProps) {
  const colors = BOARD_THEMES[theme];
  const [selected, setSelected] = useState<Square | null>(null);
  const [legalTargets, setLegalTargets] = useState<Square[]>([]);
  const pointer = useRef<{
    id: number; from: Square; x: number; y: number; moving: boolean; piece: PieceKey;
  } | null>(null);
  const [drag, setDrag] = useState<{
    from: Square; piece: PieceKey; x: number; y: number; target?: Square;
  } | null>(null);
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
    pointer.current = null;
    setDrag(null);
    setPromotion(null);
  }, [fen, orientation, viewOnly]);

  const ranks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === 'white' ? FILES : [...FILES].reverse();

  const getSquare = (fileIdx: number, rank: number): Square =>
    `${files[fileIdx]}${rank}` as Square;

  const trySelect = (sq: Square) => {
    if (viewOnly || !onMove) return;
    const piece = chess.get(sq);
    if (selected !== sq && piece && piece.color === chess.turn()) {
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

  function squareAt(x: number, y: number) {
    const node = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-square]");
    return node && boardRef.current?.contains(node) ? node.dataset.square as Square : undefined;
  }

  function movePointer(event: React.PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId || !boardRef.current) return;
    const { clientX: x, clientY: y } = event;
    if (!start.moving) {
      if (Math.hypot(x - start.x, y - start.y) < (event.pointerType === "touch" ? 8 : 4)) return;
      start.moving = true;
      setSelected(start.from);
      setLegalTargets(chess.moves({ square: start.from, verbose: true }).map(move => move.to));
    }
    const bounds = boardRef.current.getBoundingClientRect();
    const lift = event.pointerType === "touch" ? bounds.width / 16 : 0;
    setDrag({ from: start.from, piece: start.piece, x: x - bounds.left, y: y - bounds.top - lift,
      target: squareAt(x, y) });
  }

  function finishPointer(event: React.PointerEvent<HTMLDivElement>, sq: Square) {
    if (!event.isPrimary || event.button !== 0 || viewOnly) return;
    const start = pointer.current;
    pointer.current = null;
    setDrag(null);
    if (!start?.moving) {
      trySelect(sq);
      return;
    }
    const target = squareAt(event.clientX, event.clientY);
    if (target && target !== start.from) attemptMove(start.from, target);
  }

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
    <div className="relative w-full min-w-0 select-none" style={{ aspectRatio: '1 / 1' }} ref={boardRef}>
      <div className="absolute inset-0 grid grid-cols-8 grid-rows-8 overflow-hidden rounded-[6px] shadow-lg">
        {ranks.map((rank) =>
          files.map((file, fIdx) => {
            const sq = getSquare(fIdx, rank);
            const piece = chess.get(sq);
            const isLight = (FILES.indexOf(file) + rank) % 2 === 0;
            const isLastMove = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isSelected = selected === sq;
            const isLegal = legalTargets.includes(sq);
            const isCapture = isLegal && (piece || (selected && chess.get(selected)?.type === 'p' && selected[0] !== file));
            const isCheck = checkSquare === sq;

            return (
              <div
                key={sq}
                data-square={sq}
                data-legal={isLegal || undefined}
                role={viewOnly ? undefined : "button"}
                aria-label={viewOnly ? undefined : "Square " + sq}
                tabIndex={!viewOnly && (isLegal || piece?.color === chess.turn()) ? 0 : undefined}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    trySelect(sq);
                  }
                }}
                onClick={event => { if (event.detail === 0) trySelect(sq); }}
                onDragStart={event => event.preventDefault()}
                onPointerDown={event => {
                  if (!event.isPrimary || event.button !== 0 || viewOnly || !onMove) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  if (!piece || piece.color !== chess.turn()) return;
                  pointer.current = { id: event.pointerId, from: sq, x: event.clientX, y: event.clientY,
                    moving: false, piece: (piece.color + piece.type.toUpperCase()) as PieceKey };
                }}
                onPointerMove={movePointer}
                onPointerUp={event => finishPointer(event, sq)}
                onLostPointerCapture={event => {
                  if (pointer.current?.id === event.pointerId) {
                    pointer.current = null;
                    setDrag(null);
                  }
                }}
                className="relative flex items-center justify-center"
                style={{
                  touchAction: !viewOnly && piece?.color === chess.turn() ? "none" : "manipulation",
                  WebkitTouchCallout: "none",
                  outline: drag?.target === sq && isLegal ? "3px solid #fff9" : undefined,
                  outlineOffset: -3,
                  background: isLight ? colors.light : colors.dark,
                  ...(isLastMove && !drag ? { boxShadow: `inset 0 0 0 100px ${LAST_MOVE_HIGHLIGHT}` } : {}),
                  ...(isSelected && !drag ? { boxShadow: `inset 0 0 0 100px ${SELECTED_HIGHLIGHT}` } : {}),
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
                {piece && drag?.from !== sq && (
                  <PieceSvg piece={`${piece.color}${piece.type.toUpperCase()}` as PieceKey} />
                )}
                {isLegal && drag?.target !== sq && !isCapture && (
                  <div
                    className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                    style={{ width: '30%', height: '30%', background: drag ? "rgba(0,0,0,0.24)" : DEST_DOT }}
                  />
                )}
                {isLegal && drag?.target !== sq && isCapture && (
                  <div
                    className="pointer-events-none absolute inset-[6%] rounded-full"
                    style={{ border: '6px solid ' + (drag ? 'rgba(0,0,0,0.24)' : DEST_DOT) }}
                  />
                )}
                {coordinates && fIdx === 7 && (
                  <span aria-hidden="true"
                    className="pointer-events-none absolute right-0.5 top-0 text-[9px] font-bold sm:text-[11px]"
                    style={{ color: isLight ? colors.dark : colors.light }}
                    data-coordinate={rank}
                  />
                )}
                {coordinates && rank === ranks[7] && (
                  <span aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0.5 text-[9px] font-bold sm:text-[11px]"
                    style={{ color: isLight ? colors.dark : colors.light }}
                    data-coordinate={file}
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      {arrow && !drag && <ArrowOverlay mistake={mistakeArrow} from={arrow.from} to={arrow.to} orientation={orientation} />}

      {drag && (
        <div data-testid="drag-piece" aria-hidden="true"
          className="pointer-events-none absolute z-20"
          style={{ left: drag.x, top: drag.y, width: "12.5%", height: "12.5%", transform: "translate(-50%, -50%)" }}>
          <PieceSvg piece={drag.piece} />
        </div>
      )}

      {promotion && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60">
          <div role="group" aria-label="Choose promotion" className="flex flex-wrap justify-center gap-1 rounded-lg bg-card p-2">
            {['q', 'r', 'n', 'b'].map((p) => {
                const names: Record<string, string> = { q: 'queen', r: 'rook', n: 'knight', b: 'bishop' };
                return (
                  <button
                    key={p}
                    aria-label={`Promote to ${names[p]}`}
                    onClick={() => {
                      onMove?.(promotion.from, promotion.to, p);
                      setPromotion(null);
                    }}
                    className="rounded-sm p-2 leading-none hover:bg-hoverbg"
                    style={{ width: 48, height: 48 }}
                  >
                    <PieceSvg piece={`${chess.turn()}${p.toUpperCase()}` as PieceKey} />
                  </button>
                );
              })}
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
  mistake,from,
  to,
  orientation,
}: {
  from: string;
  to: string;
  orientation: 'white' | 'black';
  mistake:boolean;
}) {
  const color=mistake?'#dc2626':'#81B64C';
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
  const start = { x: a.x + ux * 2.5, y: a.y + uy * 2.5 };
  const end = { x: b.x - ux * 2.5, y: b.y - uy * 2.5 };

  return (
    <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full">
      <defs>
        <marker id={mistake?"mistake-arrow":"arrowhead"} markerWidth="4" markerHeight="3" refX="2.8" refY="1.5" orient="auto">
          <polygon points="0 0, 4 1.5, 0 3" fill={color} />
        </marker>
      </defs>
      <line
        x1={start.x}
        y1={start.y}
        x2={end.x}
        y2={end.y}
        stroke={color}
        strokeWidth={1.8}
        markerEnd={mistake?"url(#mistake-arrow)":"url(#arrowhead)"}
        opacity={0.8}
      />
    </svg>
  );
}
