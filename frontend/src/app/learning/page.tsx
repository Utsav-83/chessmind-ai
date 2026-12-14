"use client";
import {ChessLoader} from "../../components/ChessLoader";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
import type { MockPracticePlan } from "../../mocks/learning";

type Profile = components["schemas"]["Profile"];
type Recommendation = components["schemas"]["Recommendation"];
type LearningRecommendation = Recommendation & { practice_plan?: MockPracticePlan };

interface ThemeStat {
  theme: string;
  count: number;
  confidence: number;
  last_seen: string | null;
  accuracy_by_month: Record<string, number>;
  puzzle_attempts: number;
  puzzle_correct: number;
}

export default function LearningPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recommendations, setRecommendations] = useState<LearningRecommendation[]>([]);
  const [practiceRecommendation, setPracticeRecommendation] = useState<LearningRecommendation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const [profileRes, recsRes] = await Promise.all([
          api<Profile>("/api/v1/learning/profile"),
          api<LearningRecommendation[]>("/api/v1/learning/recommendations"),
        ]);
        setProfile(profileRes);
        setRecommendations(recsRes);
        setError("");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Failed to load learning profile.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  function formatThemeName(theme: string): string {
    return theme.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function getThemeStats(): ThemeStat[] {
    if (!profile) return [];
    const stats = profile.theme_stats_json as Record<string, ThemeStat>;
    return Object.entries(stats).map(([theme, data]) => ({
      theme,
      count: data.count,
      confidence: data.confidence,
      last_seen: data.last_seen,
      accuracy_by_month: data.accuracy_by_month,
      puzzle_attempts: data.puzzle_attempts,
      puzzle_correct: data.puzzle_correct,
    }));
  }

  function hasEnoughData(): boolean {
    if (!profile) return false;
    const stats = getThemeStats();
    return stats.some((s) => s.count > 0);
  }

  function gamesSkippedCount(): number {
    // In a real implementation, this would come from the backend
    // For mock, we'll return a fixed number
    return 2;
  }

  if (loading) {
    return (
      <>
        <h1 className="text-4xl font-bold">Learning</h1>
        <ChessLoader label="Loading your learning profile…"/>
      </>
    );
  }

  if (error) {
    return (
      <>
        <h1 className="text-4xl font-bold">Learning</h1>
        <div className="mt-8 rounded-card border border-error/40 bg-error/10 p-6" role="alert">
          <p className="text-error">{error}</p>
        </div>
      </>
    );
  }

  const themeStats = getThemeStats();
  const themesWithData = themeStats.filter((s) => s.count > 0);
  const skippedGames = gamesSkippedCount();

  if (practiceRecommendation) {
    const practiceStats = themeStats.find((stat) => stat.theme === practiceRecommendation.theme);
    const practicePlan = practiceRecommendation.practice_plan;
    return (
      <>
        <h1 className="text-4xl font-bold">Learning</h1>
        <section aria-labelledby="practice-plan-heading" className="mt-8 max-w-3xl rounded-card border border-line bg-card p-7 shadow-none" data-testid="practice-plan">
          <h2 id="practice-plan-heading" className="text-2xl font-semibold">Practice plan</h2>
          <h3 className="mt-5 text-xl font-semibold text-move-best">{formatThemeName(practiceRecommendation.theme)}</h3>
          <p className="mt-2 text-muted">{practicePlan?.explanation ?? practiceRecommendation.reason}</p>

          <h3 className="mt-6 text-lg font-semibold">What to look for</h3>
          {practicePlan ? (
            <ul className="mt-2 list-disc space-y-2 pl-6 text-muted">
              {practicePlan.checks.map((check) => <li key={check}>{check}</li>)}
            </ul>
          ) : (
            <p className="mt-2 text-muted">Review candidate moves and check what each one attacks or leaves undefended.</p>
          )}

          <h3 className="mt-6 text-lg font-semibold">From your games</h3>
          <p className="mt-2 text-muted">{practiceStats?.count ?? 0} positions</p>
          <p className="mt-1 text-muted">Last seen: {practiceStats?.last_seen ?? "No date recorded"}</p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <button
              type="button"
              className="rounded bg-accent px-5 py-3 font-semibold text-accent-text hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => router.push(`/puzzles?theme=${encodeURIComponent(practiceRecommendation.theme)}`)}
            >
              Start puzzles
            </button>
            <Link
              className="rounded px-2 py-2 text-move-best underline focus-visible:outline-2 focus-visible:outline-accent"
              href="#recommendations-heading"
              onClick={(event) => { event.preventDefault(); setPracticeRecommendation(null); }}
            >
              Back
            </Link>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <h1 className="text-4xl font-bold">Learning</h1>

      {error && (
        <div className="mt-4 rounded-card border border-error/40 bg-error/10 p-4" role="alert">
          <p className="text-error">{error}</p>
        </div>
      )}

      <section aria-labelledby="profile-heading" className="mt-8 rounded-card border border-line bg-card p-7 shadow-none">
        <h2 id="profile-heading" className="text-xl font-semibold">Your learning profile</h2>

        {!hasEnoughData() ? (
          <div className="mt-4 text-center py-8">
            <p className="text-muted text-lg">Not enough data yet</p>
            <p className="mt-2 text-sm text-muted">
              Play and analyze more games to build your profile. Upload games with your color specified
              to track recurring themes.
            </p>
            {skippedGames > 0 && (
              <p className="mt-3 text-sm text-warning">
                Note: {skippedGames} game{skippedGames !== 1 ? "s" : ""} skipped for lacking your color (white/black).
              </p>
            )}
          </div>
        ) : (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {themesWithData.map((stat) => (
                <article
                  key={stat.theme}
                  className="rounded-card border border-line bg-card p-5 hover:border-move-best/40 transition-colors"
                >
                  <h3 className="font-semibold text-move-best">{formatThemeName(stat.theme)}</h3>
                  <progress className="mt-3 w-full" aria-label="Confidence" max={1} value={stat.confidence} />
                  <div className="mt-2 grid gap-1 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted">Occurrences</span>
                      <span className="font-medium">{stat.count}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Confidence</span>
                      <span className="font-medium">{(stat.confidence * 100).toFixed(1)}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Puzzle accuracy</span>
                      <span className="font-medium">
                        {stat.puzzle_attempts > 0
                          ? `${((stat.puzzle_correct / stat.puzzle_attempts) * 100).toFixed(0)}% (${stat.puzzle_correct}/${stat.puzzle_attempts})`
                          : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Last seen</span>
                      <span className="font-medium">{stat.last_seen ?? "—"}</span>
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      Based on {stat.count} position{stat.count !== 1 ? "s" : ""} from your games
                    </p>
                  </div>
                </article>
              ))}
            </div>

            {skippedGames > 0 && (
              <p className="mt-4 text-sm text-warning" role="note">
                Note: {skippedGames} game{skippedGames !== 1 ? "s" : ""} skipped for lacking your color (white/black). Specify your color on upload to include them.
              </p>
            )}
          </>
        )}
      </section>

      <section aria-labelledby="recommendations-heading" className="mt-8 rounded-card border border-line bg-card p-7 shadow-none">
        <h2 id="recommendations-heading" className="text-xl font-semibold">Recommended practice</h2>

        {recommendations.length === 0 ? (
          <div className="mt-4 text-center py-8">
            <p className="text-muted">No recommendations yet</p>
            <p className="mt-2 text-sm text-muted">
              Recommendations appear when a theme has enough evidence (3+ occurrences).
            </p>
          </div>
        ) : (
          <ul className="mt-4 grid gap-3" data-testid="recommendations-list">
            {recommendations.map((rec) => (
              <li key={rec.id} className="rounded-card border border-line bg-card p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-accent/15 text-move-best text-xs font-medium px-2 py-0.5">
                        Priority {rec.priority}
                      </span>
                      <span className="text-sm font-medium text-move-best">{formatThemeName(rec.theme)}</span>
                      {rec.status === "completed" && (
                        <span className="rounded bg-success/10 text-success text-xs font-medium px-2 py-0.5">Done</span>
                      )}
                    </div>
                    <p className="mt-2 text-sm text-muted">{rec.reason}</p>
                    {rec.puzzle_id && (
                      <p className="mt-2 text-xs text-muted">Linked puzzle available</p>
                    )}
                  </div>
                  <button
                    className="flex-shrink-0 rounded border border-line px-3 py-1 text-sm text-muted hover:border-move-best/40"
                    data-testid={`rec-${rec.id}`}
                    onClick={() => setPracticeRecommendation(rec)}
                  >
                    Practice
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="progress-heading" className="mt-8 rounded-card border border-line bg-card p-7 shadow-none">
        <h2 id="progress-heading" className="text-xl font-semibold">Progress over time</h2>

        {!hasEnoughData() ? (
          <p className="mt-4 text-muted">Progress charts appear after you have analyzed games with your color specified.</p>
        ) : (
          <div className="mt-4 grid gap-6 sm:grid-cols-2">
            <div>
              <h3 className="font-medium text-muted">Accuracy by theme</h3>
              <div className="mt-3 grid gap-2">
                {themesWithData.map((stat) => (
                  <div key={stat.theme} className="rounded border border-line p-3">
                    <div className="flex justify-between text-sm">
                      <span>{formatThemeName(stat.theme)}</span>
                      <span className="font-medium">
                        {stat.puzzle_attempts > 0
                          ? `${((stat.puzzle_correct / stat.puzzle_attempts) * 100).toFixed(0)}%`
                          : "No attempts"}
                      </span>
                    </div>
                    <div className="mt-1 h-2 bg-raised rounded overflow-hidden">
                      <div
                        className="h-full bg-accent"
                        style={{
                          width: stat.puzzle_attempts > 0
                            ? `${(stat.puzzle_correct / stat.puzzle_attempts) * 100}%`
                            : "0%",
                        }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {stat.puzzle_correct}/{stat.puzzle_attempts} correct
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="font-medium text-muted">Monthly trend (sample)</h3>
              <div className="mt-3 grid gap-2">
                {themesWithData.map((stat) => (
                  <div key={`trend-${stat.theme}`} className="rounded border border-line p-3">
                    <h4 className="font-medium text-sm">{formatThemeName(stat.theme)}</h4>
                    <div className="mt-2 flex gap-2 overflow-x-auto">
                      {Object.entries(stat.accuracy_by_month).map(([month, accuracy]) => (
                        <div key={month} className="flex-shrink-0 w-24 text-center">
                          <div className="text-xs text-muted">{month}</div>
                          <div className="text-sm font-medium">
                            {(accuracy * 100).toFixed(0)}%
                          </div>
                          <div className="h-16 bg-raised rounded-t relative">
                            <div
                              className="absolute bottom-0 bg-accent w-full rounded-t"
                              style={{ height: `${accuracy * 100}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="mt-6">
          <h3 className="font-medium text-muted">Puzzle history</h3>
          <p className="mt-2 text-sm text-muted">
            {hasEnoughData()
              ? `${themesWithData.reduce((sum, s) => sum + s.puzzle_attempts, 0)} attempts across ${themesWithData.length} themes`
              : "No puzzle attempts yet."}
          </p>
        </div>
      </section>
    </>
  );
}
