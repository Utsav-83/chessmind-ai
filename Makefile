# ChessMind AI Makefile
# If make is not available, use the PowerShell scripts in scripts/

.PHONY: help up down migrate dev-real e2e-mock e2e-real test lint clean

# Default target
help:
	@echo "ChessMind AI - Available targets:"
	@echo "  up           - Start all services (docker compose up -d)"
	@echo "  down         - Stop all services (docker compose down)"
	@echo "  migrate      - Run database migrations"
	@echo "  dev-real     - Start with real backend (no mocks)"
	@echo "  e2e-mock     - Run E2E tests against mock backend"
	@echo "  e2e-real     - Run E2E tests against real backend"
	@echo "  test         - Run all tests (backend + frontend)"
	@echo "  lint         - Run linters (backend + frontend)"
	@echo "  clean        - Clean up containers and volumes"

# Docker Compose
# `up` builds the frontend first: NEXT_PUBLIC_* are inlined at build time,
# so an image built for mock mode would otherwise keep serving stale values.
up:
	docker compose -f infra/docker-compose.yml build frontend
	docker compose -f infra/docker-compose.yml up -d

down:
	docker compose -f infra/docker-compose.yml down

down-v:
	docker compose -f infra/docker-compose.yml down -v

# Database migrations
migrate:
	docker compose -f infra/docker-compose.yml run --rm api alembic upgrade head

migrate-create:
	@read -p "Migration message: " msg; \
	docker compose -f infra/docker-compose.yml run --rm api alembic revision --autogenerate -m "$$msg"

# Development with real backend (auth off the mocks)
# Export the real-mode values for compose substitution instead of sourcing
# .env.real: `set -a; . ./.env.real` would mangle CORS_ORIGINS' JSON quotes
# in sh. Values mirror .env.real. Scoped to frontend so compose also starts
# its dependencies (api -> postgres) without touching the unbuildable worker.
dev-real:
	DEBUG=false \
	SECRET_KEY=CHANGE_THIS_IN_PRODUCTION_MIN_32_CHARS \
	NEXT_PUBLIC_API_URL=http://127.0.0.1:8000 \
	NEXT_PUBLIC_MOCK_DOMAINS=games,analysis,explanations,coach,puzzles,learning,historical \
	docker compose -f infra/docker-compose.yml up -d --build frontend

# E2E tests
e2e-mock:
	rm -f frontend/.env.local
	cd frontend && npm run e2e

e2e-real:
	powershell -ExecutionPolicy Bypass -File scripts/e2e-real.ps1

# Tests
test: test-backend test-frontend

test-backend:
	docker compose -f infra/docker-compose.yml run --rm api pytest -v

test-frontend:
	cd frontend && npm run test

# Linting
lint: lint-backend lint-frontend

lint-backend:
	docker compose -f infra/docker-compose.yml run --rm api ruff check .
	docker compose -f infra/docker-compose.yml run --rm api mypy app

lint-frontend:
	cd frontend && npm run lint

# Clean up
clean:
	docker compose -f infra/docker-compose.yml down -v --remove-orphans
	docker system prune -f

# PowerShell equivalents for Windows without make
# Run these in PowerShell:
#   .\scripts\up.ps1
#   .\scripts\down.ps1
#   .\scripts\migrate.ps1
#   .\scripts\dev-real.ps1
#   .\scripts\e2e-mock.ps1
#   .\scripts\e2e-real.ps1
#   .\scripts\test.ps1
#   .\scripts\lint.ps1
#   .\scripts\clean.ps1