.PHONY: dev test lint e2e e2e-mock e2e-real schema
dev:
	cd frontend && npm run dev
schema:
	cd frontend && npm run generate:api
test:
	cd frontend && npm test
lint:
	cd frontend && npm run lint
e2e:
	cd frontend && npm run e2e
e2e-mock:
	cd frontend && npx cross-env NEXT_PUBLIC_MOCK_DOMAINS=auth,games,analysis,explanations,coach,puzzles,learning,historical npm run e2e
e2e-real:
	cd frontend && npx cross-env NEXT_PUBLIC_MOCK_DOMAINS= npm run e2e
