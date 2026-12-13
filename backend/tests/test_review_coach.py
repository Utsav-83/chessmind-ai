"""FR-14/FR-17: no invented exchanges, moves or stats."""
import asyncio

import chess
from app.engine.play_style import exchanged
from app.services.llm import FakeLLMProvider
from app.services.review_coach import interpret


def test_fr14_trade_requires_a_non_pawn_capture_and_immediate_recapture():
    b = chess.Board()
    for san in "e4 e5 Nf3 Nc6 Bb5 a6".split():
        b.push_san(san)
    take = b.parse_san("Bxc6")
    assert exchanged(b, take, chess.Move.from_uci("d7c6"))
    assert not exchanged(b, take, chess.Move.from_uci("a6a5"))
    assert not exchanged(b, take, None)
    assert not exchanged(b, b.parse_san("Nxe5"), chess.Move.from_uci("c6e5"))


def test_fr17_only_supported_intents_and_exercises_survive():
    provider = FakeLLMProvider()
    data = {"question": "How can I stop flagging?", "topics": ["clock", "other"]}
    good = {"topic": "clock", "exercise": "reflect"}
    for reply in [good, {**good, "topic": "Qh7"}, {**good, "comment": "100%"}, {}]:
        provider.set_responses([{"content": reply}])
        assert asyncio.run(interpret(provider, data)) == (good if reply == good else None)
    provider.fail_next()
    assert asyncio.run(interpret(provider, data)) is None
