# Release checklist

Statuses are based on recorded evidence only. `UNVERIFIED` means the required
check has not been recorded; `HUMAN` requires the named person's judgment.

## P15 release items

| ID | Requirement | Evidence / release gate | Status |
|---|---|---|---|
| P15.1 | Production build excludes MSW/banner; mock mode remains usable | Production bundle inspection and mock E2E | UNVERIFIED |
| P15.2 | Every OpenAPI operation has a contract test (NFR-06) | Full backend test run | UNVERIFIED |
| P15.3 | ID-taking routes enforce cross-user ownership (NFR-05) | Route-matrix test | UNVERIFIED |
| P15.4 | Upload limits, strict CORS, and rate limits (NFR-04) | Backend tests | UNVERIFIED |
| P15.5 | Dependency and secret scans run in CI (NFR-04) | CI workflow inspection and completed scan run | IMPLEMENTED, RUN UNVERIFIED |
| P15.6 | Performance report and NFR-01 result (NFR-01) | `docs/PERF.md`; representative 40-move benchmark | UNVERIFIED |
| P15.7 | Database backup and tested restore (NFR-08) | `scripts/backup.sh` and isolated restore test | UNVERIFIED |
| P15.8 | Clean-machine setup succeeds (NFR-08) | README procedure on a fresh machine | HUMAN |
| P15.9 | Seed script and demo runbook (FR-18) | `scripts/seed.py`, `docs/DEMO.md`, successful seed run | IMPLEMENTED, RUN UNVERIFIED |
| P15.10 | Requirement traceability and honest gaps (NFR-09) | `docs/TRACEABILITY.md`; spot-check five rows | PREPARED, SPOT-CHECK UNVERIFIED |
| P15.11 | Checklist records evidence or HUMAN for each gate (FR-18) | This file | PREPARED, REVIEW UNVERIFIED |
| P15.12 | Backend tests, mock E2E, and real E2E all green | Recorded `make test`, `make e2e-mock`, `make e2e-real` runs | FAILED / INCOMPLETE |

The saved `frontend/e2e-mock-run.txt` records 31 passed and 1 failed. The
failure is the multi-move puzzle test expecting a rejected `pin` puzzle. No
completed backend suite or real-mode suite is recorded here.

## Backup and restore verification procedure (not yet run)

1. Set `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` (from a protected secret
   source), `PGDATABASE`, and `BACKUP_DIR`; then run `bash scripts/backup.sh`.
2. Create a new empty database whose name ends in `_scratch`, set
   `RESTORE_DATABASE_URL` to that database, and restore the backup file with
   `pg_restore --exit-on-error --no-owner --no-acl --dbname="$RESTORE_DATABASE_URL" "$BACKUP_FILE"`.
3. Verify expected tables and representative rows in that scratch database.
   Never use `--clean` or `--create` for this restore test and never point the
   restore URL at the source database.
4. Separately verify Alembic upgrade and downgrade on another empty scratch
   database. Record commands and results before changing P15.7 from UNVERIFIED.

## Human sign-off

| ID | Required person action | Status |
|---|---|---|
| H1 | Review `docs/openapi.yaml` and confirm no needed endpoint or field is missing | HUMAN |
| H2 | Compare stored engine results with hand-run Stockfish on 10 personal positions at depth 12, one thread | HUMAN |
| H3 | Re-verify 20 published puzzles at depth 24; confirm no second winning move | HUMAN |
| H4 | Have a strong player rate 20 explanations | HUMAN |
| H5 | Insert an error into 20 real LLM outputs and confirm validator rejection | HUMAN |
| H6 | Compare labels on three personal games with a trusted analysis site and calibrate D4 | HUMAN |
| H7 | Benchmark a representative 40-move game on target hardware against 60 seconds | HUMAN |
| H8 | Follow the README on a fresh machine | HUMAN |
| H9 | Observe three players completing upload through a solved puzzle without help | HUMAN |
| H10 | Review terms of any online game source before enabling it | HUMAN |
