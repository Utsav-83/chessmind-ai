"""Configured Origin allowlist stays consistent with CORS settings (NFR-04)."""

import pytest

from app.core import middleware


@pytest.mark.parametrize(
    "origin,allowed",
    [
        ("http://127.0.0.1:3005", True),
        ("http://localhost:3005", True),
        ("https://evil.example", False),
    ],
)
def test_NFR_04_origin_check_uses_configured_cors_origins(
    monkeypatch: pytest.MonkeyPatch, origin: str, allowed: bool
) -> None:
    monkeypatch.setattr(middleware.settings, "DEBUG", False)
    monkeypatch.setattr(
        middleware.settings,
        "CORS_ORIGINS",
        ["http://localhost:3005", "http://127.0.0.1:3005"],
    )
    assert middleware._origin_allowed(origin) is allowed
