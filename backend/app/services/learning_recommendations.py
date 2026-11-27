"""Evidence-based practice recommendations (FR-15)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.player_profile import PlayerProfile
from app.models.puzzle import Puzzle, VerificationStatus
from app.models.recommendation import Recommendation, RecommendationStatus
from app.services.learning import LearningEvidenceService, ThemeStats


class LearningRecommendationService:
    """Refresh user profile evidence and pending recommendations."""

    def __init__(
        self,
        session: AsyncSession,
        evidence_service: LearningEvidenceService | None = None,
    ) -> None:
        self.session = session
        self.evidence_service = evidence_service or LearningEvidenceService(session)

    async def list_for_user(self, user_id: uuid.UUID) -> list[Recommendation]:
        """Refresh recommendations from evidence, then return the user's records."""
        evidence = await self.evidence_service.build_profile(user_id)
        theme_stats = evidence["theme_stats_json"]
        confidence = evidence["confidence_json"]

        profile_result = await self.session.execute(
            select(PlayerProfile).where(PlayerProfile.user_id == user_id)
        )
        profile = profile_result.scalar_one_or_none()
        now = datetime.now(UTC)
        if profile is None:
            profile = PlayerProfile(
                user_id=user_id,
                theme_stats_json=theme_stats,
                confidence_json=confidence,
            )
            self.session.add(profile)
        else:
            profile.theme_stats_json = theme_stats
            profile.confidence_json = confidence
            profile.updated_at = now
        await self.session.flush()

        visible_puzzles_result = await self.session.execute(
            select(Puzzle).where(
                Puzzle.verification_status == VerificationStatus.VERIFIED,
                (Puzzle.owner_user_id.is_(None)) | (Puzzle.owner_user_id == user_id),
            )
        )
        puzzle_by_theme: dict[str, Puzzle] = {}
        for puzzle in visible_puzzles_result.scalars().all():
            puzzle_by_theme.setdefault(puzzle.theme, puzzle)

        existing_result = await self.session.execute(
            select(Recommendation).where(
                Recommendation.user_id == user_id,
            ).order_by(Recommendation.created_at)
        )
        existing_by_theme: dict[str, Recommendation] = {}
        pending_by_theme: dict[str, Recommendation] = {}
        for recommendation in existing_result.scalars().all():
            existing_by_theme.setdefault(recommendation.theme, recommendation)
            if recommendation.status == RecommendationStatus.PENDING:
                pending_by_theme[recommendation.theme] = recommendation

        eligible: list[tuple[str, ThemeStats, Puzzle]] = []
        for theme, stats in theme_stats.items():
            if stats["evidence_count"] < 3:
                continue
            selected_puzzle = puzzle_by_theme.get(theme)
            if selected_puzzle is not None:
                eligible.append((theme, stats, selected_puzzle))
        eligible.sort(
            key=lambda item: (
                -float(item[1].get("weighted_evidence", 0.0)),
                item[0],
            )
        )

        eligible_themes = {theme for theme, _stats, _puzzle in eligible}
        for theme, recommendation in pending_by_theme.items():
            if theme not in eligible_themes:
                recommendation.status = RecommendationStatus.DISMISSED

        for priority, (theme, stats, puzzle) in enumerate(eligible, start=1):
            evidence_count = int(stats["evidence_count"])
            game_errors = int(stats.get("game_errors", 0))
            puzzle_attempts = int(stats.get("puzzle_attempts", 0))
            theme_confidence = float(confidence.get(theme, 0.0))
            reason = (
                f"This theme appears in {game_errors} own-side game errors and "
                f"{puzzle_attempts} puzzle attempts ({evidence_count} observations; "
                f"confidence {theme_confidence:.2f})."
            )
            pending_recommendation = pending_by_theme.get(theme)
            if pending_recommendation is None:
                # Respect completed/dismissed/in-progress choices instead of
                # recreating the same suggestion on every profile read.
                if theme in existing_by_theme:
                    continue
                pending_recommendation = Recommendation(
                    user_id=user_id,
                    player_profile_id=profile.id,
                    puzzle_id=puzzle.id,
                    theme=theme,
                    reason=reason,
                    priority=priority,
                    status=RecommendationStatus.PENDING,
                )
                self.session.add(pending_recommendation)
            else:
                pending_recommendation.player_profile_id = profile.id
                pending_recommendation.puzzle_id = puzzle.id
                pending_recommendation.reason = reason
                pending_recommendation.priority = priority

        await self.session.flush()
        result = await self.session.execute(
            select(Recommendation)
            .where(Recommendation.user_id == user_id)
            .order_by(Recommendation.priority, Recommendation.created_at)
        )
        return list(result.scalars().all())
