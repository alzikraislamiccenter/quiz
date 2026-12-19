import { isAdmin } from "@/lib/admin";
import { db, type Submission } from "@/lib/db";
import AdminLogin from "@/components/AdminLogin";
import AdminDashboard from "@/components/AdminDashboard";
import { decodeLocal, localDb, useLocalDb } from "@/lib/local-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!(await isAdmin())) return <AdminLogin />;
  const rows = useLocalDb ? localDb().prepare("SELECT * FROM quiz_submissions WHERE status <> 'in_progress' ORDER BY submitted_at DESC").all().map(decodeLocal) : await db()`SELECT id, student_name, father_name,
    questions, answers, started_at, expires_at, submitted_at, status, marks, email_state,
    email_attempts, email_last_error
    FROM quiz_submissions WHERE status <> 'in_progress' ORDER BY submitted_at DESC`;
  const submissions = (rows as unknown as Submission[]).map((row) => ({
    id: row.id, studentName: row.student_name, fatherName: row.father_name,
    questions: row.questions, answers: row.answers, startedAt: new Date(row.started_at).toISOString(),
    submittedAt: row.submitted_at ? new Date(row.submitted_at).toISOString() : null,
    status: row.status, marks: row.marks,
    emailState: row.email_state, emailAttempts: row.email_attempts,
    emailLastError: row.email_last_error
  }));
  return <AdminDashboard submissions={submissions} />;
}
