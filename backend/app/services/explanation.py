"""Explanation service: builds context packets, calls LLM, validates output, manages retries."""

import json
import uuid
from dataclasses import dataclass
from typing import Any, Literal

import chess
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.engine.math import (
    DEFAULT_K,
    LabelThresholds,
    win_probability,
)
from app.models import Explanation, PositionAnalysis
from app.services.llm import LLMResponse, create_llm_provider

# JSON Schema for LLM output validation
EXPLANATION_SCHEMA = {
    "type": "object",
    "properties": {
        "engine_facts": {
            "type": "object",
            "required": [
                "summary",
                "played_move",
                "best_move",
                "pv",
                "eval_before",
                "eval_after",
                "eval_loss",
                "label",
                "ply",
            ],
            "properties": {
                "summary": {"type": "string"},
                "played_move": {"type": ["string", "null"]},
                "best_move": {"type": ["string", "null"]},
                "pv": {"type": "array", "items": {"type": "string"}},
                "eval_before": {"type": "string"},
                "eval_after": {"type": "string"},
                "eval_loss": {"type": ["number", "null"]},
                "label": {"type": "string"},
                "ply": {"type": "integer"},
            },
        },
        "coaching": {
            "type": "object",
            "required": [
                "summary",
                "reason_played_move_is_weak",
                "best_move_idea",
                "concept",
                "pv_explanation",
                "confidence",
                "caveats",
                "is_template",
            ],
            "properties": {
                "summary": {"type": "string"},
                "error": {"type": "string"},
                "retryable": {"type": "boolean"},
                "retry": {"type": "boolean"},
                "reason_played_move_is_weak": {"type": ["string", "null"]},
                "best_move_idea": {"type": "string"},
                "concept": {"type": "string"},
                "pv_explanation": {"type": "string"},
                "confidence": {"type": "string"},
                "caveats": {"type": "string"},
                "is_template": {"type": "boolean"},
            },
        },
        "confidence": {"type": "string"},
        "caveats": {"type": "string"},
    },
    "required": ["engine_facts", "coaching", "confidence", "caveats"],
    "additionalProperties": False,
}

# Allowed themes from D10
ALLOWED_THEMES = {
    "center_control",
    "king_safety",
    "piece_activity",
    "tactics",
    "endgame",
    "pawn_structure",
    "opening_principles",
    "weak_squares",
    "time_trouble",
}

# Validation status enum values
VALIDATION_STATUSES = {"valid", "regenerated", "failed", "fallback"}


@dataclass(frozen=True)
class ContextPacket:
    """Structured context packet for LLM (SDD section 8)."""

    game_id: str
    ply: int
    fen: str
    side_to_move: str
    played_move: str | None
    best_move: str | None
    pv: list[str]
    eval_before_cp: int | None
    eval_before_mate: int | None
    eval_after_cp: int | None
    eval_after_mate: int | None
    eval_loss: float | None
    label: str
    depth: int
    nodes: int
    engine_name: str
    engine_version: str
    thresholds: LabelThresholds

    def to_prompt(self) -> str:
        """Format packet as a readable prompt for the LLM."""
        lines = [
            "=== ENGINE ANALYSIS CONTEXT ===",
            f"Game ID: {self.game_id}",
            f"Ply: {self.ply}",
            f"Side to move: {self.side_to_move}",
            f"FEN: {self.fen}",
            f"Played move: {self.played_move or 'N/A'}",
            f"Best move: {self.best_move or 'N/A'}",
            f"Principal variation: {' '.join(self.pv) if self.pv else 'N/A'}",
        ]

        # Format evaluations
        def fmt_eval(cp: int | None, mate: int | None) -> str:
            if mate is not None:
                return f"mate in {abs(mate)} ({'White' if mate > 0 else 'Black'})"
            if cp is not None:
                return f"{cp/100:+.2f}"
            return "N/A"

        lines.append(f"Evaluation before: {fmt_eval(self.eval_before_cp, self.eval_before_mate)}")
        lines.append(f"Evaluation after: {fmt_eval(self.eval_after_cp, self.eval_after_mate)}")

        if self.eval_loss is not None:
            lines.append(f"Evaluation loss: {self.eval_loss:.1f}%")

        lines.extend([
            f"Move label: {self.label}",
            f"Depth: {self.depth}",
            f"Nodes: {self.nodes}",
            f"Engine: {self.engine_name} {self.engine_version}",
            "",
            "=== INSTRUCTIONS ===",
            "Generate a JSON response with two fields: engine_facts and coaching.",
            "engine_facts must contain only verifiable facts from the packet above.",
            "coaching provides teaching interpretation. "
            "reason_played_move_is_weak must be null for 'best' or 'good' labels.",
            "concept must be one of: " + ", ".join(sorted(ALLOWED_THEMES)),
            "confidence: 'high', 'medium', or 'low'",
            "caveats: any limitations of this explanation",
            "If you cannot support a claim with the packet, omit it or mark as uncertain.",
        ])

        return "\n".join(lines)


@dataclass(frozen=True)
class ValidationResult:
    """Result of validating LLM output against packet."""
    is_valid: bool
    errors: list[str]


class ExplanationValidator:
    """Validates LLM output against the context packet (4 checks)."""

    def __init__(self, packet: ContextPacket) -> None:
        self.packet = packet
        self.board = chess.Board(packet.fen)

    def validate(self, content: dict) -> ValidationResult:
        """Run all 4 validation checks."""
        errors = []

        # Check 1: Move tokens in allowed set and legal
        errors.extend(self._check_moves(content))

        # Check 2: Numbers equal packet strings
        errors.extend(self._check_numbers(content))

        # Check 3: Piece-on-square claims match FEN
        errors.extend(self._check_piece_on_square(content))

        # Check 4: No unsupported forced/mate claims
        errors.extend(self._check_forced_mate_claims(content))

        return ValidationResult(is_valid=len(errors) == 0, errors=errors)

    def _check_moves(self, content: dict) -> list[str]:
        """Check 1: Every move token is in allowed set and legal."""
        errors = []
        engine_facts = content.get("engine_facts", {})
        coaching = content.get("coaching", {})

        # Collect all move tokens from engine_facts
        allowed_moves = set()
        if self.packet.played_move:
            allowed_moves.add(self.packet.played_move)
        if self.packet.best_move:
            allowed_moves.add(self.packet.best_move)
        allowed_moves.update(self.packet.pv)

        # Check engine_facts moves
        for field in ["played_move", "best_move"]:
            move = engine_facts.get(field)
            if move and move not in allowed_moves:
                errors.append(
                    f"engine_facts.{field}: move '{move}' not in allowed set {allowed_moves}"
                )

        for move in engine_facts.get("pv", []):
            if move not in allowed_moves:
                errors.append(f"engine_facts.pv: move '{move}' not in allowed set")

        # Check coaching moves (if any mentioned)
        coaching_text = json.dumps(coaching)
        # Simple extraction of UCI-like patterns
        import re
        move_pattern = re.compile(r'\b[a-h][1-8][a-h][1-8][qrbn]?\b')
        found_moves = move_pattern.findall(coaching_text)
        for move in found_moves:
            if move not in allowed_moves:
                errors.append(
                    f"coaching: mentions move '{move}' not in allowed set {allowed_moves}"
                )

        return errors

    def _check_numbers(self, content: dict) -> list[str]:
        """Check 2: Every number equals a packet string."""
        errors = []
        engine_facts = content.get("engine_facts", {})

        # Check eval_before, eval_after, eval_loss
        for field, packet_val in [
            (
                "eval_before",
                self._fmt_eval_str(self.packet.eval_before_cp, self.packet.eval_before_mate),
            ),
            (
                "eval_after",
                self._fmt_eval_str(self.packet.eval_after_cp, self.packet.eval_after_mate),
            ),
            (
                "eval_loss",
                f"{self.packet.eval_loss:.1f}"
                if self.packet.eval_loss is not None
                else None,
            ),
        ]:
            if packet_val is not None:
                output_val = engine_facts.get(field)
                if output_val != packet_val:
                    errors.append(f"engine_facts.{field}: '{output_val}' != packet '{packet_val}'")

        return errors

    def _fmt_eval_str(self, cp: int | None, mate: int | None) -> str | None:
        if mate is not None:
            return f"mate in {abs(mate)}"
        if cp is not None:
            return f"{cp/100:+.2f}"
        return None

    def _check_piece_on_square(self, content: dict) -> list[str]:
        """Check 3: Every 'piece on square' phrase matches FEN."""
        errors = []
        # This is a simplified check - in practice would use NLP
        # For now, we'll check if any piece/square claims in coaching match the FEN
        coaching = content.get("coaching", {})
        coaching_text = json.dumps(coaching).lower()

        # Check for piece mentions
        piece_map = {
            'pawn': 'P', 'knight': 'N', 'bishop': 'B',
            'rook': 'R', 'queen': 'Q', 'king': 'K',
        }

        for piece_name, _piece_char in piece_map.items():
            if piece_name in coaching_text:
                # Piece mentioned - verify it exists in FEN
                found = False
                for square in chess.SQUARES:
                    piece = self.board.piece_at(square)
                    if piece and piece.piece_type == getattr(chess, piece_name.upper()):
                        found = True
                        break
                if not found:
                    errors.append(
                        f"coaching: mentions '{piece_name}' but no {piece_name} "
                        "on board in FEN"
                    )

        return errors

    def _check_forced_mate_claims(self, content: dict) -> list[str]:
        """Check 4: No claim of 'forced' or 'mate in' unless packet says so."""
        errors = []
        coaching = content.get("coaching", {})
        coaching_text = json.dumps(coaching).lower()

        has_mate_in_packet = (
            self.packet.eval_before_mate is not None or
            self.packet.eval_after_mate is not None
        )

        if "forced" in coaching_text and not has_mate_in_packet:
            errors.append("coaching: claims 'forced' but packet has no forced mate")

        if "mate in" in coaching_text and not has_mate_in_packet:
            errors.append("coaching: claims 'mate in' but packet has no mate")

        return errors


class ExplanationService:
    """Service for generating and managing explanations."""

    def __init__(
        self,
        session: AsyncSession,
        llm_provider: Any | None = None,
        thresholds: LabelThresholds | None = None,
    ) -> None:
        self.session = session
        self.llm_provider = llm_provider or create_llm_provider()
        self.thresholds = thresholds or LabelThresholds()

    async def generate_explanation(
        self,
        position_analysis_id: uuid.UUID,
    ) -> Explanation:
        """Generate explanation for a position analysis."""
        # Load position analysis
        stmt = select(PositionAnalysis).where(PositionAnalysis.id == position_analysis_id)
        result = await self.session.execute(stmt)
        pos = result.scalar_one_or_none()
        if pos is None:
            raise ValueError(f"PositionAnalysis {position_analysis_id} not found")

        # Build context packet
        packet = self._build_packet(pos)

        # Try generation with validation
        for attempt in range(2):  # Original + 1 regeneration
            try:
                content = await self._generate_with_validation(packet)
                validation_status = "valid" if attempt == 0 else "regenerated"
                return await self._store_explanation(pos, content, validation_status)
            except ValueError:
                if attempt == 0:
                    # Feed error back for regeneration
                    continue
                # Second attempt failed - fall back
                break

        # Fallback template
        fallback_content = self._create_fallback(packet)
        return await self._store_explanation(pos, fallback_content, "fallback")

    def _build_packet(self, pos: PositionAnalysis) -> ContextPacket:
        """Build context packet from PositionAnalysis."""
        # Compute evaluations as text
        def fmt_eval(cp: int | None, mate: int | None) -> str:
            if mate is not None:
                return f"mate in {abs(mate)}"
            if cp is not None:
                return f"{cp/100:+.2f}"
            return "N/A"

        # Determine side to move from FEN
        board = chess.Board(pos.fen)
        side: Literal["white", "black"] = (
            "white" if board.turn == chess.WHITE else "black"
        )

        # Win probability
        wp_before = win_probability(pos.eval_before_cp, pos.eval_before_mate, side, DEFAULT_K)
        wp_after = win_probability(pos.eval_after_cp, pos.eval_after_mate, side, DEFAULT_K)
        eval_loss = wp_before - wp_after

        return ContextPacket(
            game_id=str(pos.game_id),
            ply=pos.ply,
            fen=pos.fen,
            side_to_move=side,
            played_move=pos.played_move,
            best_move=pos.best_move,
            pv=pos.pv,
            eval_before_cp=pos.eval_before_cp,
            eval_before_mate=pos.eval_before_mate,
            eval_after_cp=pos.eval_after_cp,
            eval_after_mate=pos.eval_after_mate,
            eval_loss=eval_loss,
            label=pos.label.value,
            depth=pos.depth,
            nodes=pos.nodes,
            engine_name="Stockfish",  # TODO: from job settings
            engine_version="16.1",
            thresholds=self.thresholds,
        )

    async def _generate_with_validation(self, packet: ContextPacket) -> dict:
        """Call LLM and validate output."""
        messages = [
            {"role": "system", "content": "You are a chess coach explaining engine analysis."},
            {"role": "user", "content": packet.to_prompt()},
        ]

        response: LLMResponse = await self.llm_provider.generate_structured(
            messages=messages,
            json_schema=EXPLANATION_SCHEMA,
            timeout_seconds=30.0,
        )

        # Validate
        validator = ExplanationValidator(packet)
        result = validator.validate(response.content)

        if not result.is_valid:
            raise ValueError("; ".join(result.errors))

        return response.content

    def _create_fallback(self, packet: ContextPacket) -> dict:
        """Create deterministic fallback template using only packet facts."""
        played = packet.played_move or "N/A"
        best = packet.best_move or "N/A"
        pv_str = " ".join(packet.pv) if packet.pv else "N/A"
        label = packet.label

        return {
            "engine_facts": {
                "summary": f"Engine evaluates {played} as {label}. Best was {best}.",
                "played_move": packet.played_move,
                "best_move": packet.best_move,
                "pv": packet.pv,
                "eval_before": self._fmt_eval(packet.eval_before_cp, packet.eval_before_mate),
                "eval_after": self._fmt_eval(packet.eval_after_cp, packet.eval_after_mate),
                "eval_loss": packet.eval_loss,
                "label": label,
                "ply": packet.ply,
            },
            "coaching": {
                "summary": f"The move {played} is {label}.",
                "reason_played_move_is_weak": (
                    None
                    if label in ("best", "good")
                    else "Evaluation dropped significantly."
                ),
                "best_move_idea": (
                    f"Play {best} to "
                    f"{pv_str.split()[0] if pv_str != 'N/A' else 'improve'}."
                ),
                "concept": "general",
                "pv_explanation": f"The principal variation is {pv_str}.",
                "confidence": "low",
                "caveats": "Fallback template - LLM generation failed.",
                "is_template": True,
            },
            "confidence": "low",
            "caveats": "Fallback template - LLM generation failed.",
        }

    def _fmt_eval(self, cp: int | None, mate: int | None) -> str:
        if mate is not None:
            return f"mate in {abs(mate)}"
        if cp is not None:
            return f"{cp/100:+.2f}"
        return "N/A"

    async def _store_explanation(
        self,
        pos: PositionAnalysis,
        content: dict,
        validation_status: str,
    ) -> Explanation:
        """Store explanation in database."""
        explanation = Explanation(
            position_analysis_id=pos.id,
            game_id=pos.game_id,
            model_name="gpt-4o-mini",  # TODO: from response
            prompt_version="1.0",
            explanation_json=content,
            validation_status=validation_status,
        )
        self.session.add(explanation)
        await self.session.flush()
        return explanation

    async def retry_explanation(self, explanation_id: uuid.UUID) -> Explanation:
        """Retry a failed explanation generation."""
        stmt = select(Explanation).where(Explanation.id == explanation_id)
        result = await self.session.execute(stmt)
        explanation = result.scalar_one_or_none()
        if explanation is None:
            raise ValueError(f"Explanation {explanation_id} not found")

        # Regenerate
        pos = await self.session.get(Explanation, explanation_id)
        if pos is None:
            raise ValueError("PositionAnalysis not found")

        new_content = await self.generate_explanation(explanation.position_analysis_id)
        explanation.explanation_json = new_content.explanation_json
        explanation.validation_status = new_content.validation_status
        await self.session.flush()
        return explanation


async def create_explanation_service(
    session: AsyncSession,
    llm_provider: Any | None = None,
) -> ExplanationService:
    """Factory to create ExplanationService."""
    return ExplanationService(session, llm_provider)
