-- Runs on first postgres volume init only.
-- Backend conftest.py points TEST_DATABASE_URL at chessmind_test; without
-- this script a fresh clone (or CI) has no such database and every test
-- run fails at connection time.
SELECT 'CREATE DATABASE chessmind_test'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'chessmind_test')
\gexec
