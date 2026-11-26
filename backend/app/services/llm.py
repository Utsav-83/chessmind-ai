"""LLM Gateway: provider interface, FakeLLMProvider, and real provider."""

import asyncio
import json
import os
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any

import httpx
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential_jitter,
)


class LLMError(Exception):
    """Base exception for LLM errors."""
    pass


class LLMTimeoutError(LLMError):
    """Raised when LLM request times out."""
    pass


class LLMProviderError(LLMError):
    """Raised when LLM provider returns an error."""
    pass


@dataclass(frozen=True)
class LLMResponse:
    """Structured response from LLM."""
    content: dict
    model_name: str
    prompt_version: str


class LLMProvider(ABC):
    """Abstract LLM provider interface."""

    @abstractmethod
    async def generate_structured(
        self,
        messages: list[dict[str, str]],
        json_schema: dict[str, Any],
        *,
        timeout_seconds: float = 30.0,
    ) -> LLMResponse:
        """Generate structured output from the LLM.

        Args:
            messages: List of messages with 'role' and 'content'.
            json_schema: JSON Schema for the expected output.
            timeout_seconds: Request timeout.

        Returns:
            LLMResponse with content, model_name, and prompt_version.

        Raises:
            LLMTimeoutError: If request times out.
            LLMProviderError: If provider returns an error.
        """
        pass


class FakeLLMProvider(LLMProvider):
    """Fake LLM provider for testing. Scriptable per test."""

    def __init__(self) -> None:
        self._responses: list[LLMResponse] = []
        self._fail_next: bool = False
        self._timeout_next: bool = False
        self._call_count = 0

    def set_responses(self, responses: list[dict]) -> None:
        """Set scripted responses for sequential calls."""
        self._responses = [
            LLMResponse(
                content=r["content"],
                model_name=r.get("model_name", "fake-model"),
                prompt_version=r.get("prompt_version", "1.0"),
            )
            for r in responses
        ]
        self._call_count = 0

    def fail_next(self) -> None:
        """Make the next call fail."""
        self._fail_next = True

    def timeout_next(self) -> None:
        """Make the next call timeout."""
        self._timeout_next = True

    async def generate_structured(
        self,
        messages: list[dict[str, str]],
        json_schema: dict[str, Any],
        *,
        timeout_seconds: float = 30.0,
    ) -> LLMResponse:
        if self._timeout_next:
            self._timeout_next = False
            await asyncio.sleep(timeout_seconds + 1)
            raise LLMTimeoutError("Fake provider timed out")

        if self._fail_next:
            self._fail_next = False
            raise LLMProviderError("Fake provider failed")

        if self._call_count < len(self._responses):
            response = self._responses[self._call_count]
            self._call_count += 1
            return response

        # Default valid response matching the schema
        return LLMResponse(
            content={
                "engine_facts": {
                    "summary": "Test summary",
                    "played_move": "e2e4",
                    "best_move": "e2e4",
                    "pv": ["e2e4"],
                    "eval_before": "+0.2",
                    "eval_after": "+0.3",
                    "eval_loss": "0.1",
                    "label": "best",
                    "ply": 1,
                },
                "coaching": {
                    "summary": "Good move",
                    "reason_played_move_is_weak": None,
                    "best_move_idea": "Control center",
                    "concept": "center_control",
                    "pv_explanation": "Develop piece",
                    "confidence": "high",
                    "caveats": "",
                    "is_template": False,
                },
                "confidence": "high",
                "caveats": "",
            },
            model_name="fake-model",
            prompt_version="1.0",
        )


class OpenAIProvider(LLMProvider):
    """OpenAI LLM provider with timeouts and backoff."""

    def __init__(
        self,
        api_key: str,
        model: str = "gpt-4o-mini",
        base_url: str | None = None,
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.base_url = base_url or "https://api.openai.com/v1"
        self._client: Any | None = None

    def _get_client(self) -> Any:
        if self._client is None:
            import httpx
            self._client = httpx.AsyncClient(
                base_url=self.base_url,
                headers={"Authorization": f"Bearer {self.api_key}"},
                timeout=60.0,
            )
        return self._client

    @retry(
        retry=retry_if_exception_type((httpx.TimeoutException, httpx.NetworkError)),
        wait=wait_exponential_jitter(initial=1, max=10),
        stop=stop_after_attempt(3),
    )
    async def generate_structured(
        self,
        messages: list[dict[str, str]],
        json_schema: dict[str, Any],
        *,
        timeout_seconds: float = 30.0,
    ) -> LLMResponse:
        import httpx

        client = self._get_client()

        # Build the request with JSON schema enforcement
        payload = {
            "model": self.model,
            "messages": messages,
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "explanation_output",
                    "schema": json_schema,
                    "strict": True,
                },
            },
            "temperature": 0.1,
        }

        try:
            response = await asyncio.wait_for(
                client.post("/chat/completions", json=payload),
                timeout=timeout_seconds,
            )
            response.raise_for_status()
            data = response.json()
        except httpx.TimeoutException as e:
            raise LLMTimeoutError(
                f"OpenAI request timed out after {timeout_seconds}s"
            ) from e
        except httpx.HTTPStatusError as e:
            raise LLMProviderError(
                f"OpenAI error: {e.response.status_code} - {e.response.text}"
            ) from e

        content_str = data["choices"][0]["message"]["content"]
        try:
            content = json.loads(content_str)
        except json.JSONDecodeError as e:
            raise LLMProviderError(f"Failed to parse LLM JSON: {e}") from e

        return LLMResponse(
            content=content,
            model_name=data.get("model", self.model),
            prompt_version="1.0",
        )


def create_llm_provider() -> LLMProvider:
    """Factory to create LLM provider based on environment."""
    provider = os.environ.get("LLM_PROVIDER", "fake").lower()

    if provider == "openai":
        api_key = os.environ.get("LLM_API_KEY")
        if not api_key:
            raise LLMError("LLM_API_KEY not set for OpenAI provider")
        model = os.environ.get("LLM_MODEL", "gpt-4o-mini")
        return OpenAIProvider(api_key=api_key, model=model)

    return FakeLLMProvider()
