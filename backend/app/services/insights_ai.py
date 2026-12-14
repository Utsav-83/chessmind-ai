"""FR-07/15/17. Server-side NVIDIA worker for the web coaches. Never print provider output."""
import asyncio
import json
import os
import sys

import httpx

from app.services.llm import LLMProvider, LLMResponse
from app.services.practice_plan import generate
from app.services.review_coach import interpret


class NvidiaProvider(LLMProvider):
    error = "invalid"

    async def generate_structured(self, messages: list[dict[str, str]], json_schema: dict,
                                  *, timeout_seconds: float = 30) -> LLMResponse:
        model = os.getenv("NVIDIA_MODEL") or "nvidia/nemotron-3.5-super-vl-120b-a12b"
        payload = {
            "model": model, "messages": messages,
            "reasoning_effort": "none", "max_tokens": 600,
            "response_format": {"type": "json_schema", "json_schema": {
                "name": "chess_practice", "schema": json_schema, "strict": True}},
        }
        try:
            async with httpx.AsyncClient(
                base_url="https://integrate.api.nvidia.com/v1",
                headers={"Authorization": "Bearer " + os.environ["NVIDIA_API_KEY"].strip()},
                timeout=timeout_seconds,
            ) as client:
                response = await asyncio.wait_for(
                    client.post("/chat/completions", json=payload), timeout_seconds)
                response.raise_for_status()
                content = response.json()["choices"][0]["message"]["content"]
                return LLMResponse(json.loads(content), model, "1.0")
        except httpx.HTTPStatusError as exc:
            self.error = {401: "access", 403: "access", 429: "limit", 404: "model",
                          400: "model", 422: "model"}.get(exc.response.status_code, "service")
            raise
        except (asyncio.TimeoutError, httpx.TimeoutException):
            self.error = "timeout"
            raise
        except httpx.RequestError:
            self.error = "connection"
            raise


async def run(mode: str, data: dict) -> dict | list:
    provider: LLMProvider
    if mode == "move":
        from app.services.game_tutor import explain
        try:
            return await explain(None, data)
        except Exception:
            return {"error": "engine"}
    if os.getenv("NVIDIA_API_KEY", "").strip():
        provider = NvidiaProvider()
    else:
        return {"error": "missing"}

    if mode == "question":
        result = await interpret(provider, {k: data[k] for k in ("topics", "question", "previous") if k in data})
    elif mode == "plan":
        facts = {k: data[k] for k in ("games", "style") if k in data}
        facts["priorities"] = [{k: item[k] for k in ("area", "affected", "eligible", "confidence")
                                if k in item} for item in data["priorities"]]
        result = await generate(provider, facts)
    else:
        return {"error": "invalid"}
    return result or {"error": getattr(provider, "error", "invalid")}


if __name__ == "__main__":
    try:
        print(json.dumps(asyncio.run(run(sys.argv[1], json.load(sys.stdin)))))
    except Exception:
        print(json.dumps({"error": "service"}))
