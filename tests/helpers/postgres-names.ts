// The names the test run's Postgres is reached by (tests/helpers/postgres.ts makes it; test-db.ts copies its template).
// Only this computer can reach it, and only while the tests run.

/** The database made from the migrations, which each test file's own database is a copy of. */
export const TEMPLATE = "prosophic_template";
export const TEST_PASSWORD = "tests";
