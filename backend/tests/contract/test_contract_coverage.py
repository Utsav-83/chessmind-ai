"""Contract coverage test: every operationId in docs/openapi.yaml must have a contract test.

This test loads the OpenAPI spec, extracts all operationIds, and verifies that
for each one there exists at least one contract test that exercises it.
"""

from pathlib import Path
import re
import yaml
import pytest


def _load_openapi_spec() -> dict:
    """Load the OpenAPI spec from docs/openapi.yaml."""
    here = Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / "docs" / "openapi.yaml"
        if candidate.exists():
            with candidate.open(encoding="utf-8") as f:
                return yaml.safe_load(f)
    raise FileNotFoundError("docs/openapi.yaml not found")


def _extract_operation_ids(spec: dict) -> set[str]:
    """Extract all operationIds from the OpenAPI spec."""
    operation_ids = set()
    for path, methods in (spec.get("paths") or {}).items():
        if not isinstance(methods, dict):
            continue
        for method, op in methods.items():
            if method.lower() in ("get", "post", "put", "patch", "delete", "head", "options") and isinstance(op, dict):
                op_id = op.get("operationId")
                if op_id:
                    operation_ids.add(op_id)
    return operation_ids


def _find_covered_operation_ids() -> set[str]:
    """Find all operationIds that have contract tests by scanning test files.

    Looks for explicit operationId string references in test files, such as:
    - validate_response_against_openapi(response, "operationId", spec)
    - _validate(openapi_spec, "operationId", status, body)
    - _find_operation(openapi_spec, "operationId")
    - operationId in test method names or comments
    """
    here = Path(__file__).resolve()
    test_dir = here.parent
    covered = set()

    # Known operationIds from the OpenAPI spec - we scan for these exact strings
    # in the contract test files
    all_known_ops = {
        "health", "register", "login", "logout", "getMe", "deleteMe", "exportMe", "deleteMeExport",
        "listGames", "uploadGame", "getGame", "getGameAnalysis", "startAnalysis",
        "getAnalysisJob", "retryAnalysisJob", "cancelAnalysisJob",
        "listExplanations", "startExplanation", "retryExplanation",
        "coachChat",
        "searchHistoricalGames", "importHistoricalGame",
        "nextPuzzle", "generatePuzzle", "puzzleHint", "submitPuzzleAttempt",
        "getLearningProfile", "listRecommendations",
        "listIntegrations", "connectIntegrationAccount", "getIntegrationAccount",
        "deleteIntegrationAccount", "syncIntegrationAccount", "listIntegrationGames",
    }

    # Scan all contract test files
    for test_file in test_dir.glob("test_*_contract.py"):
        content = test_file.read_text(encoding="utf-8")
        # Also scan base test_contract.py
        for op_id in all_known_ops:
            # Look for the operationId as a quoted string in the test file
            # Pattern: "operationId" or 'operationId' in function calls, assertions, etc.
            if re.search(rf'["\']\s*{re.escape(op_id)}\s*["\']', content):
                covered.add(op_id)

    # Also check the base test_contract.py
    base_test = test_dir / "test_contract.py"
    if base_test.exists():
        content = base_test.read_text(encoding="utf-8")
        for op_id in all_known_ops:
            if re.search(rf'["\']\s*{re.escape(op_id)}\s*["\']', content):
                covered.add(op_id)

    return covered


class TestContractCoverage:
    """Test that every OpenAPI operationId has contract test coverage."""

    def test_all_operations_have_contract_tests(self):
        """Every operationId in openapi.yaml must have at least one contract test."""
        spec = _load_openapi_spec()
        all_ops = _extract_operation_ids(spec)
        covered_ops = _find_covered_operation_ids()

        # Operations that are allowed to not have contract tests yet
        ALLOWED_UNCOVERED = {
            "health",  # Tested in test_health.py (not a contract test per se)
        }

        uncovered = all_ops - covered_ops - ALLOWED_UNCOVERED

        if uncovered:
            # Print all operations for debugging
            print("\n=== ALL OPERATION IDs IN OPENAPI ===")
            for op in sorted(all_ops):
                status = "✓" if op in covered_ops else "✗"
                if op in ALLOWED_UNCOVERED:
                    status = "⊘"
                print(f"  {status} {op}")

            print("\n=== COVERED BY CONTRACT TESTS ===")
            for op in sorted(covered_ops):
                print(f"  ✓ {op}")

            raise AssertionError(
                f"\n{len(uncovered)} operation(s) lack contract test coverage:\n"
                + "\n".join(f"  - {op}" for op in sorted(uncovered))
                + "\n\nAdd contract tests for these operations in backend/tests/contract/"
            )

        print(f"\n✓ All {len(all_ops)} operations have contract test coverage")
        print(f"  (Allowed uncovered: {', '.join(sorted(ALLOWED_UNCOVERED))})")