"use client";
import { useCallback, useState } from 'react';
import { useEffect } from 'react';
import type { BoardTheme } from './board/ChessBoard';

const KEY = 'chessmind-board-theme';
const THEMES: BoardTheme[] = ['brown', 'green', 'blue', 'grey'];

export function useBoardTheme(): [BoardTheme, (t: BoardTheme) => void] {
  const [theme, setTheme] = useState<BoardTheme>('brown');

  useEffect(() => {
    try {
      const stored = localStorage.getItem(KEY);
      if (stored && (THEMES as string[]).includes(stored)) setTheme(stored as BoardTheme);
    } catch {
      /* localStorage unavailable */
    }
  }, []);

  const update = useCallback((t: BoardTheme) => {
    setTheme(t);
    try {
      localStorage.setItem(KEY, t);
    } catch {
      /* localStorage unavailable */
    }
  }, []);

  return [theme, update];
}