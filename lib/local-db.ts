import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { databaseUrl, type Submission } from "@/lib/db";

// A persistent SQLite database makes local development usable without a hosted
// Postgres account. Production always uses a configured Postgres URL.
export const useLocalDb = !databaseUrl() && process.env.NODE_ENV !== "production";

let connection: any;

export function localDb(): any {
  if (!useLocalDb) throw new Error("Local database is only available in development");
  if (connection) return connection;
  const directory = join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });
  const { DatabaseSync } = require("node:sqlite");
  const testName = process.env.QUIZ_TEST_DB_NAME;
  const filename = testName && /^quiz-test-[a-z0-9-]+\.sqlite$/.test(testName)
    ? testName : "quiz-dev.sqlite";
  connection = new DatabaseSync(join(directory, filename));
  connection.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS quiz_submissions (
      id TEXT PRIMARY KEY, session_token_hash TEXT NOT NULL UNIQUE,
      student_name TEXT NOT NULL, father_name TEXT NOT NULL,
      class_name TEXT NOT NULL DEFAULT '', roll_number TEXT NOT NULL DEFAULT '',
      contact_number TEXT NOT NULL DEFAULT '', questions TEXT NOT NULL,
      answers TEXT NOT NULL, started_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      submitted_at TEXT, status TEXT NOT NULL DEFAULT 'in_progress', marks INTEGER,
      email_state TEXT NOT NULL DEFAULT 'pending', email_attempts INTEGER NOT NULL DEFAULT 0,
      email_next_attempt_at TEXT, email_claimed_at TEXT, email_sent_at TEXT,
      email_last_error TEXT
    );
    CREATE TABLE IF NOT EXISTS admin_login_attempts (
      ip_hash TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0,
      window_started_at TEXT NOT NULL
    );
  `);
  return connection;
}

export function decodeLocal(row: any): Submission {
  return { ...row, questions: JSON.parse(row.questions), answers: JSON.parse(row.answers) } as Submission;
}
