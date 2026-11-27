"""Bidirectional route parity: FastAPI app.openapi() vs docs/openapi.yaml.

Every route the backend serves must appear in the contract (wrong mounts fail
here). Every contract route must be implemented unless it belongs to a domain
whose backend is not built yet (PENDING_BACKEND_PREFIXES). OperationIds must
match wherever method+path agree. Path parameter names are normalised
({game_id} == {id}) because they do not appear in the request URL.
"""

from __future__ import annotations

import re
from pathlib import Path

import yaml

from app.main import app

_HTTP_METHODS = ("get", "post", "put", "patch", "delete")

# Contract paths whose backend module does not exist yet (domain still mocked
# or not started). Remove a prefix only when that domain's routes are mounted.
PENDING_BACKEND_PREFIXES: tuple[str, ...] = ()


def _load_contract() -> dict:
    here = Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / "docs" / "openapi.yaml"
        if candidate.exists():
            with candidate.open(encoding="utf-8") as f:
                return yaml.safe_load(f)
    raise FileNotFoundError("docs/openapi.yaml not found in any parent of tests/")


def _normalise_path(path: str) -> str:
    return re.sub(r"\{[^}]+\}", "{}", path)


def _ops(spec: dict) -> dict[tuple[str, str], str]:
    """Map (METHOD, normalised_path) -> operationId."""
    out: dict[tuple[str, str], str] = {}
    for path, methods in (spec.get("paths") or {}).items():
        if not isinstance(methods, dict):
            continue
        for method, op in methods.items():
            if method not in _HTTP_METHODS or not isinstance(op, dict):
                continue
            key = (method.upper(), _normalise_path(path))
            out[key] = op.get("operationId") or ""
    return out


def _is_pending(path: str) -> bool:
    return any(path.startswith(prefix) for prefix in PENDING_BACKEND_PREFIXES)


def _format(keys: set[tuple[str, str]], ops: dict) -> str:
    lines = [f"{m:6} {p}  op={ops[(m, p)]}" for m, p in sorted(keys)]
    return "\n".join(lines) if lines else "(none)"


def test_no_mounted_route_is_classified_pending() -> None:
    backend_ops = _ops(app.openapi())
    mounted_api = {
        key: operation_id
        for key, operation_id in backend_ops.items()
        if key[1].startswith("/api/v1/")
    }
    pending_mounted = {
        key for key in mounted_api if _is_pending(key[1])
    }
    assert not pending_mounted, _format(pending_mounted, mounted_api)


def test_route_parity_bidirectional() -> None:
    contract_ops = _ops(_load_contract())
    backend_ops = _ops(app.openapi())

    # Only API routes are part of the contract surface.
    backend_api = {k: v for k, v in backend_ops.items() if k[1].startswith("/api/v1/")}
    pending_mounted = {key for key in backend_api if _is_pending(key[1])}

    backend_only = set(backend_api) - set(contract_ops)
    contract_only = {
        k for k in set(contract_ops) - set(backend_api) if not _is_pending(k[1])
    }
    pending_contract_only = {
        k for k in set(contract_ops) - set(backend_api) if _is_pending(k[1])
    }
    id_mismatch = {
        k for k in set(backend_api) & set(contract_ops) if backend_api[k] != contract_ops[k]
    }

    problems: list[str] = []
    if pending_mounted:
        problems.append(
            "MOUNTED_ROUTE_CLASSIFIED_PENDING:\n"
            + _format(pending_mounted, backend_api)
        )
    if backend_only:
        problems.append(
            "BACKEND_ONLY (served but not in docs/openapi.yaml):\n"
            + _format(backend_only, backend_api)
        )
    if contract_only:
        problems.append(
            "CONTRACT_ONLY (in docs/openapi.yaml, not mounted, not pending):\n"
            + _format(contract_only, contract_ops)
        )
    if id_mismatch:
        lines = [
            f"{m:6} {p}  backend={backend_api[(m, p)]!r} contract={contract_ops[(m, p)]!r}"
            for m, p in sorted(id_mismatch)
        ]
        problems.append("OPERATION_ID_MISMATCH:\n" + "\n".join(lines))

    if problems:
        # Pending contract-only routes are reported for visibility but do not fail.
        note = _format(pending_contract_only, contract_ops)
        raise AssertionError(
            "\n\n".join(problems)
            + f"\n\nPENDING_BACKEND_ONLY (allowed, domain not built yet):\n{note}"
        )
