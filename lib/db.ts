import postgres from "postgres";

let client: ReturnType<typeof postgres> | undefined;

export function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
  client ??= postgres(process.env.DATABASE_URL, { max: 2, idle_timeout: 20 });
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
