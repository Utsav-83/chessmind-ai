"use client";

import React, {useEffect, useState} from "react";

// Historical facts from https://worldchesschampionship2023.fide.com/chess-champions
const facts = [
  "Emanuel Lasker held the world chess title for 27 years, from 1894 to 1921.",
  "Magnus Carlsen won the Candidates and beat Viswanathan Anand for the world title in the same year, 2013.",
  "Wilhelm Steinitz became the first world chess champion in 1886.",
  "José Raúl Capablanca won the world title in his home city of Havana in 1921.",
  "Mikhail Tal went from chess master to world champion in just three years.",
  "Bobby Fischer won the 1972 world championship match by four points.",
  "Three years after losing his world title, Emanuel Lasker won the 1924 New York tournament.",
];

type Props = {label: string; completed?: number; total?: number | null};

export function ChessLoader({label, completed, total}: Props) {
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    let rotation: ReturnType<typeof setInterval> | undefined;
    const delay = setTimeout(() => {
      setIndex(Math.floor(Math.random() * facts.length));
      rotation = setInterval(() => setIndex(i => ((i ?? 0) + 1) % facts.length), 8000);
    }, 1500);
    return () => {
      clearTimeout(delay);
      clearInterval(rotation);
    };
  }, []);

  const percent = total && total > 0 && completed !== undefined && Number.isFinite(completed)
    ? Math.min(100, Math.floor(100 * Math.max(0, completed) / total)) : null;

  return <div className="my-3 flex min-w-0 max-w-xl items-center gap-3 text-sm">
    <div className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent/10 text-move-best">
      <span aria-hidden="true" className="absolute inset-0 rounded-full border-2 border-accent/20 border-t-accent motion-safe:animate-spin" />
      <span aria-hidden="true" className={percent === null ? "text-2xl" : "font-bold tabular-nums"}>
        {percent === null ? "♞" : percent + "%"}
      </span>
    </div>
    <div className="min-w-0">
      <div role="status" className="font-medium">{label}{percent !== null && <span className="sr-only"> {percent}%</span>}</div>
      {index !== null && <aside aria-live="off" className="mt-1 leading-snug text-muted">
        <strong className="text-move-best">Chess history · </strong>{facts[index]}
      </aside>}
    </div>
  </div>;
}
