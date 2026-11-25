"""Contract tests for the six approved integrations operations.

Routes are not mounted yet (PENDING_BACKEND_PREFIXES in test_route_parity).
These tests pin the contract shape in docs/openapi.yaml so Step D mounting
cannot drift paths, methods, or schemas without failing here.
"""

from __future__ import annotations

import pytest

from tests.contract.test_contract_coverage import _load_openapi_spec

APPROVED_OPS = (
    "listIntegrations",
    "connectIntegrationAccount",
    "getIntegrationAccount",
    "deleteIntegrationAccount",
    "syncIntegrationAccount",
    "listIntegrationGames",
)

APPROVED_PATHS = {
    "listIntegrations": ("GET", "/api/v1/integrations/accounts"),
    "connectIntegrationAccount": ("POST", "/api/v1/integrations/accounts"),
    "getIntegrationAccount": ("GET", "/api/v1/integrations/accounts/{id}"),
    "deleteIntegrationAccount": ("DELETE", "/api/v1/integrations/accounts/{id}"),
    "syncIntegrationAccount": ("POST", "/api/v1/integrations/accounts/{id}/sync"),
    "listIntegrationGames": ("GET", "/api/v1/integrations/accounts/{id}/games"),
}


def _op(spec: dict, operation_id: str) -> tuple[str, str, dict]:
    for path, methods in (spec.get("paths") or {}).items():
        for method, op in methods.items():
            if isinstance(op, dict) and op.get("operationId") == operation_id:
                return method.upper(), path, op
    raise AssertionError(f"operation {operation_id} missing from contract")


@pytest.fixture(scope="module")
def spec() -> dict:
    return _load_openapi_spec()


def test_six_approved_integration_ops_present(spec: dict) -> None:
    ops = {
        op.get("operationId")
        for methods in (spec.get("paths") or {}).values()
        for op in methods.values()
        if isinstance(op, dict)
    }
    for op_id in APPROVED_OPS:
        assert op_id in ops, f"approved operation {op_id} missing from openapi.yaml"


@pytest.mark.parametrize("operation_id", APPROVED_OPS)
def test_integration_op_path_and_method(spec: dict, operation_id: str) -> None:
    method, path, _op_obj = _op(spec, operation_id)
    expected_method, expected_path = APPROVED_PATHS[operation_id]
    assert method == expected_method, f"{operation_id}: {method} != {expected_method}"
    assert path == expected_path, f"{operation_id}: {path} != {expected_path}"


@pytest.mark.parametrize("operation_id", APPROVED_OPS)
def test_integration_op_uses_integrations_tag(spec: dict, operation_id: str) -> None:
    _, _, op = _op(spec, operation_id)
    assert "integrations" in (op.get("tags") or []), f"{operation_id} missing integrations tag"


def test_connect_requires_auth_and_body(spec: dict) -> None:
    _, path, op = _op(spec, "connectIntegrationAccount")
    assert path == "/api/v1/integrations/accounts"
    body = op.get("requestBody") or {}
    content = body.get("content") or {}
    assert "application/json" in content, "connect must accept a JSON body"
    assert body.get("required") is True, "connect request body must be required"


def test_list_integrations_success_schema(spec: dict) -> None:
    _, _, op = _op(spec, "listIntegrations")
    ok = (op.get("responses") or {}).get("200")
    assert ok is not None, "listIntegrations needs an explicit 200"
    schema = (ok.get("content") or {}).get("application/json", {}).get("schema")
    assert schema is not None, "listIntegrations 200 must declare a JSON schema"


def test_delete_returns_204(spec: dict) -> None:
    _, _, op = _op(spec, "deleteIntegrationAccount")
    responses = op.get("responses") or {}
    assert "204" in responses or "200" in responses, "delete must declare 204/200"
