"""FR-17/FR-15. No calls to a real model."""
import asyncio
import json

import httpx
import pytest

from app.services.insights_ai import run


def test_fr17_nvidia_constrains_output_and_excludes_game_records(monkeypatch):
    monkeypatch.setenv("NVIDIA_API_KEY", "test-only")
    monkeypatch.setenv("NVIDIA_MODEL", "test-model")

    async def respond(self, path, *, json):
        assert str(self.base_url) == "https://integrate.api.nvidia.com/v1/"
        assert path == "/chat/completions"
        assert json["model"] == "test-model"
        assert json["reasoning_effort"] == "none"
        assert json["response_format"]["type"] == "json_schema"
        assert "private game" not in str(json)
        return httpx.Response(200, request=httpx.Request("POST", path),
            json={"choices": [{"message": {"content": '{"topic":"clock","exercise":"recall"}'}}]})

    monkeypatch.setattr(httpx.AsyncClient, "post", respond)
    data = {"question": "Time?", "topics": ["clock"], "games": "private game"}
    assert asyncio.run(run("question", data)) == {"topic": "clock", "exercise": "recall"}


@pytest.mark.parametrize("status,code", [(401, "access"), (429, "limit"), (503, "service")])
def test_fr17_only_safe_failure_codes_reach_client(monkeypatch, status, code):
    monkeypatch.setenv("NVIDIA_API_KEY", "test-only")

    async def fail(*args, **kwargs):
        return httpx.Response(status, request=httpx.Request("POST", "https://example.invalid"),
                              text="private payload")

    monkeypatch.setattr(httpx.AsyncClient, "post", fail)
    assert asyncio.run(run("question", {"question": "Why?", "topics": ["clock"]})) == {"error": code}


def test_fr15_rejects_invalid_plan(monkeypatch):
    monkeypatch.setenv("NVIDIA_API_KEY", "test-only")

    async def invalid(*args, **kwargs):
        return httpx.Response(200, request=httpx.Request("POST", "https://example.invalid"),
            json={"choices": [{"message": {"content": json.dumps({"days": []})}}]})

    monkeypatch.setattr(httpx.AsyncClient, "post", invalid)
    assert asyncio.run(run("plan", {"priorities": [{"area": "clock"}]})) == {"error": "invalid"}


def test_fr17_nvidia_timeout_does_not_retry_or_contact_other_provider(monkeypatch):
    monkeypatch.setenv("NVIDIA_API_KEY", "test-only")
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    calls = []

    async def timeout(self, *args, **kwargs):
        calls.append((self.base_url.host, self.timeout.read))
        raise httpx.ReadTimeout("private")

    monkeypatch.setattr(httpx.AsyncClient, "post", timeout)
    data = {"topics": ["reply"], "question": "Why?"}
    assert asyncio.run(run("question", data)) == {"error": "timeout"}
    assert calls == [("integrate.api.nvidia.com", 12)]
    monkeypatch.delenv("NVIDIA_API_KEY")
    assert asyncio.run(run("question", data)) == {"error": "missing"}
    assert len(calls) == 1


@pytest.mark.engine
def test_fr07_cached_choice_uses_local_engine_only(monkeypatch):
    import chess
    monkeypatch.setenv("NVIDIA_API_KEY", "test-only")

    async def forbidden(*args, **kwargs):
        pytest.fail("The local worker must never make a network request")

    monkeypatch.setattr(httpx.AsyncClient, "post", forbidden)
    board = chess.Board()
    for move in ("f3", "e5", "g4"):
        board.push_san(move)
    data = {"fen": board.fen(), "move": "d8h4",
            "choice": {"topic": "best", "exercise": "recall"}}
    result = asyncio.run(run("move", data))
    assert result["ai"] and "Qh4#" in result["answer"]
    data["choice"] = None
    offline = asyncio.run(run("move", data))
    assert not offline["ai"] and offline["answer"] == result["answer"]
