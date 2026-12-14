"""FR-07/17. Keep the selected position and all move generation local."""
import os

import chess
import chess.engine

from app.engine.bulk import analyze, evaluate_for_mover
from app.services.llm import LLMProvider
from app.services.review_coach import interpret

DRILLS = {
    "compare": "Compare the replies to two candidate moves before choosing.",
    "recall": "Hide the line and try the position again from memory.",
    "reflect": "Which threat did you check first?",
    "apply": "Before your next move, look for your opponent’s checks and captures.",
}


async def explain(provider: LLMProvider | None, data: dict) -> dict:
    board = chess.Board(data["fen"])
    if not board.is_valid() or board.is_game_over():
        raise ValueError("Invalid position")
    move = board.parse_uci(data["move"])
    if not board.is_legal(move):
        raise ValueError("Invalid move")
    side = chess.COLOR_NAMES[board.turn]
    next_board = board.copy()
    next_board.push(move)
    with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"], timeout=5) as engine:
        before = analyze(engine, board, True, 1)
        after = analyze(engine, next_board, True, 1)
    facts = evaluate_for_mover(board, move, side, before, after)
    topics = ["best", "reply", "mistake", "practice", "other"]
    choice = await interpret(provider, {
        "question": data["question"],
        "topics": topics,
    }) if provider else data.get("choice")
    if not (isinstance(choice, dict) and choice.get("topic") in topics
            and isinstance(choice.get("exercise"), str) and choice["exercise"] in DRILLS):
        choice = None
    topic = choice["topic"] if choice else "mistake"
    played, best = facts["played"], facts["best"]
    exercise = DRILLS[choice["exercise"]] if choice else None
    if next_board.is_checkmate():
        answer = f"{played} delivers checkmate."
        if choice:
            exercise = "Step back one move and find the mate again. Which escape squares are covered?"
    elif next_board.is_game_over():
        answer = f"{played} ends the game in a draw."
        if played != best:
            answer += f" Stockfish preferred {best}."
    else:
        reply = after[0]["pv"][0]
        san = next_board.san(reply)
        if san.endswith("#"):
            consequence = f"{san} is checkmate."
        elif next_board.is_capture(reply):
            target = next_board.piece_type_at(reply.to_square) or chess.PAWN
            consequence = f"{san} captures a {chess.piece_name(target)}."
        elif next_board.gives_check(reply):
            consequence = f"{san} gives check."
        else:
            consequence = f"Stockfish expects {san} in reply."
        mate = facts["before"].get("mate_in")
        already_lost = mate and ((mate > 0) != board.turn)
        if san.endswith("#"):
            answer = f"After {played}, {san} is checkmate."
            if already_lost:
                answer += f" {side.title()} was already facing forced mate."
            if played != best:
                answer += f" Stockfish preferred {best}."
            if choice:
                exercise = "Step back and look for every check your opponent could play."
        elif played == best:
            answer = f"{played} matches Stockfish’s first choice. {consequence}"
        else:
            loss = facts["loss"]
            assessment = (f"{side.title()}’s estimated win chance fell by {loss:.0f} percentage points after {played}."
                          if loss >= 1 else f"Stockfish found little change in win chance after {played}.")
            if already_lost:
                assessment = f"{side.title()} was already facing forced mate before {played}."
            if facts["missed"]:
                assessment = f"{played} missed a forced checkmate."
            alternative = f"Stockfish prefers {best}."
            sentences = [assessment, alternative, consequence]
            if topic == "reply":
                sentences = [consequence, alternative]
            elif topic == "best":
                sentences = [alternative, assessment, consequence]
            answer = " ".join(sentences)
    return {"answer": answer, "line": facts["line"], "ai": bool(choice),
            "exercise": exercise,
            "fallback": None if choice else getattr(provider, "error", "invalid" if provider else "missing")}
