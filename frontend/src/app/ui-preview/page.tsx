"use client";

import { ChessBoard } from "../../components/newui/board/ChessBoard";
import { MiniBoard } from "../../components/newui/board/MiniBoard";
import { MoveList } from "../../components/newui/board/MoveList";
import { EvalBar } from "../../components/analysis/EvalBar";
import { Badge } from "../../components/newui/ui/Badge";
import { Button } from "../../components/newui/ui/Button";
import { Card, CardTitle } from "../../components/newui/ui/Card";
import { Tabs } from "../../components/newui/ui/Tabs";
import { useBoardTheme } from "../../components/newui/useBoardTheme";
import { useState } from "react";

const STARTING_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const mockPositionAnalysis = {
  id: "preview",
  game_id: "preview",
  ply: 1,
  fen: STARTING_FEN,
  played_move: "e2e4",
  eval_before: { perspective: "white" as const, cp: 20 },
  eval_after: { perspective: "white" as const, cp: 15 },
  best_move: "e2e4",
  pv: ["e2e4"],
  depth: 18,
  nodes: 100000,
  label: "best" as const,
  is_critical: false,
};

const sampleMoves = [
  { san: "e4", ply: 0, classification: "best" },
  { san: "e5", ply: 1, classification: "best" },
  { san: "Nf3", ply: 2, classification: "best" },
  { san: "Nc6", ply: 3, classification: "good" },
  { san: "Bb5", ply: 4, classification: "best" },
  { san: "a6", ply: 5, classification: "inaccuracy" },
  { san: "Ba4", ply: 6, classification: "best" },
  { san: "Nf6", ply: 7, classification: "best" },
  { san: "O-O", ply: 8, classification: "best" },
  { san: "Be7", ply: 9, classification: "good" },
];

export default function UIPreviewPage() {
  const [theme, setTheme] = useBoardTheme();
  const [currentPly, setCurrentPly] = useState(0);

  return (
    <div className="newui min-h-screen p-8 space-y-10 font-sans">
      <header>
        <h1 className="font-display text-3xl font-bold text-primary mb-2">NewUI Component Preview</h1>
        <p className="text-muted">Static preview of newui components with hardcoded data</p>
      </header>

      <section aria-labelledby="boards-heading">
        <h2 id="boards-heading" className="font-display text-xl font-semibold text-primary mb-4">Boards</h2>
        <div className="flex flex-col md:flex-row gap-8 items-start">
          <Card className="w-full md:w-1/2">
            <CardTitle className="mb-4">ChessBoard (White orientation)</CardTitle>
            <div className="flex justify-center">
              <ChessBoard
                fen={STARTING_FEN}
                orientation="white"
                theme={theme}
                coordinates
                viewOnly
              />
            </div>
          </Card>

          <Card className="w-full md:w-1/2">
            <CardTitle className="mb-4">MiniBoard (Black orientation)</CardTitle>
            <div className="flex justify-center">
              <MiniBoard
                fen={STARTING_FEN}
                orientation="black"
                theme={theme}
              />
            </div>
          </Card>
        </div>
      </section>

      <section aria-labelledby="eval-heading">
        <h2 id="eval-heading" className="font-display text-xl font-semibold text-primary mb-4">EvalBar (Existing Component)</h2>
        <Card>
          <CardTitle className="mb-4">Evaluation Bar with Fixed Position</CardTitle>
          <div className="flex items-center gap-6">
            <EvalBar selectedPosition={mockPositionAnalysis} visible={true} />
            <div className="text-sm text-muted">
              cp: {mockPositionAnalysis.eval_after.cp} | White win%: ~52%
            </div>
          </div>
        </Card>
      </section>

      <section aria-labelledby="moves-heading">
        <h2 id="moves-heading" className="font-display text-xl font-semibold text-primary mb-4">MoveList</h2>
        <Card className="max-w-md">
          <CardTitle className="mb-4">Sample Game (Ruy Lopez)</CardTitle>
          <MoveList moves={sampleMoves} currentPly={currentPly} onSelectPly={setCurrentPly} />
        </Card>
      </section>

      <section aria-labelledby="ui-heading">
        <h2 id="ui-heading" className="font-display text-xl font-semibold text-primary mb-4">UI Components</h2>

        <Card className="mb-6">
          <CardTitle className="mb-4">Badges</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">Neutral</Badge>
            <Badge tone="best">Best</Badge>
            <Badge tone="good">Good</Badge>
            <Badge tone="inaccuracy">Inaccuracy</Badge>
            <Badge tone="mistake">Mistake</Badge>
            <Badge tone="blunder">Blunder</Badge>
            <Badge tone="accent">Accent</Badge>
          </div>
        </Card>

        <Card className="mb-6">
          <CardTitle className="mb-4">Buttons</CardTitle>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button variant="primary" size="sm">Small</Button>
            <Button variant="primary" size="lg">Large</Button>
            <Button variant="primary" disabled>Disabled</Button>
          </div>
        </Card>

        <Card className="mb-6">
          <CardTitle className="mb-4">Tabs</CardTitle>
          <Tabs
            tabs={[
              { id: "overview", label: "Overview", content: <div className="py-4 text-primary">Overview content</div> },
              { id: "analysis", label: "Analysis", content: <div className="py-4 text-primary">Analysis content</div> },
              { id: "moves", label: "Moves", content: <div className="py-4 text-primary">Moves content</div> },
            ]}
            initialTab="overview"
            ariaLabel="Preview tabs"
          />
        </Card>

        <Card className="mb-6">
          <CardTitle className="mb-4">Theme Picker</CardTitle>
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-sm text-muted">Board theme:</span>
            {(["brown", "green", "blue", "grey"] as const).map((t) => (
              <Button
                key={t}
                variant={theme === t ? "primary" : "secondary"}
                size="sm"
                onClick={() => setTheme(t)}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </Button>
            ))}
          </div>
        </Card>
      </section>

      <footer className="pt-8 border-t border-line text-center text-sm text-muted">
        <p>Preview page at <code>/ui-preview</code> — requires login (mock auth) to view due to auth guard.</p>
        <p className="mt-1">Log in at <code>/login</code> with any email/password, then navigate to <code>/ui-preview</code>.</p>
      </footer>
    </div>
  );
}