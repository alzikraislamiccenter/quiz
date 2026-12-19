import postgres from "postgres";

let client: ReturnType<typeof postgres> | undefined;

export function databaseUrl() {
  const urls = [process.env.DATABASE_URL, process.env.NASHEED_QUIZ_DB_DATABASE_URL];
  return urls.find((url) => /^postgres(?:ql)?:\/\//i.test(url ?? ""));
}

export function db() {
  const url = databaseUrl();
  if (!url) throw new Error("A PostgreSQL database URL is not configured");
  client ??= postgres(url, { max: 2, idle_timeout: 20 });
  return client;
}

export type Submission = {
  id: string;
  student_name: string;
  father_name: string;
  class_name: string;
  roll_number: string;
  contact_number: string;
  questions: string[];
  answers: string[];
  started_at: Date;
  expires_at: Date;
  submitted_at: Date | null;
  status: "in_progress" | "submitted" | "expired";
  marks: number | null;
  email_state: "pending" | "sending" | "sent";
  email_attempts: number;
  email_last_error: string | null;
};
