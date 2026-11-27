"""Structural contract coverage: every operationId in docs/openapi.yaml is defined.

Complements the HTTP contract tests in test_*_contract.py: operations whose
routes are not mounted yet (or live behind heavy fixtures) still must carry a
well-formed contract entry (summary, tags, explicit success response).
"""

from __future__ import annotations

import pytest

from tests.contract.test_contract_coverage import _extract_operation_ids, _load_openapi_spec

_HTTP_METHODS = ("get", "post", "put", "patch", "delete")


def _find_operation(spec: dict, operation_id: str) -> tuple[str, str, dict]:
    for path, methods in (spec.get("paths") or {}).items():
        if not isinstance(methods, dict):
            continue
        for method, op in methods.items():
            if method.lower() in _HTTP_METHODS and isinstance(op, dict):
                if op.get("operationId") == operation_id:
                    return method.lower(), path, op
    raise AssertionError(f"operation {operation_id} not found in contract")


@pytest.fixture(scope="module")
def spec() -> dict:
    return _load_openapi_spec()


def test_openapi_declares_expected_operation_count(spec: dict) -> None:
    ops = _extract_operation_ids(spec)
    assert len(ops) == 35, f"expected 35 operationIds, found {len(ops)}: {sorted(ops)}"


@pytest.mark.parametrize(
    "operation_id",
    sorted(
        {
            "cancelAnalysisJob",
            "coachChat",
            "connectIntegrationAccount",
            "deleteIntegrationAccount",
            "deleteMe",
            "deleteMeExport",
            "exportMe",
            "generatePuzzle",
            "getAnalysisJob",
            "getGame",
            "getGameAnalysis",
            "getIntegrationAccount",
            "getLearningProfile",
            "getLearningProgress",
            "getMe",
            "health",
            "importHistoricalGame",
            "listExplanations",
            "listGames",
            "listIntegrationGames",
            "listIntegrations",
            "listRecommendations",
            "login",
            "logout",
            "nextPuzzle",
            "puzzleHint",
            "register",
            "retryAnalysisJob",
            "retryExplanation",
            "searchHistoricalGames",
            "startAnalysis",
            "startExplanation",
            "submitPuzzleAttempt",
            "syncIntegrationAccount",
            "uploadGame",
        }
    ),
)
def test_operation_is_well_formed_in_contract(spec: dict, operation_id: str) -> None:
    method, path, op = _find_operation(spec, operation_id)
    assert path.startswith("/api/v1/"), f"{operation_id} path must live under /api/v1: {path}"
    assert op.get("summary"), f"{operation_id} missing summary"
    assert op.get("tags"), f"{operation_id} missing tags"
    responses = op.get("responses") or {}
    success = next(
        (code for code in responses if str(code).startswith(("200", "201", "202", "204"))),
        None,
    )
    assert success is not None, f"{operation_id} has no explicit 2xx response"
    assert method in _HTTP_METHODS
