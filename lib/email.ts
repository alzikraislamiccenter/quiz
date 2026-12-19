import { db, type Submission } from "@/lib/db";
import { decodeLocal, localDb, useLocalDb } from "@/lib/local-db";

const RECIPIENT = "arasim.official@gmail.com";

function emailText(row: Submission) {
  const lines = [
    "Nasheed Recitation Assessment",
    "",
    `Student Full Name: ${row.student_name}`,
    `Father's Name: ${row.father_name}`,
    `Submission reference: ${row.id.slice(0, 8).toUpperCase()}`,
    `Quiz start time: ${new Date(row.started_at).toISOString()}`,
    `Submission time: ${row.submitted_at ? new Date(row.submitted_at).toISOString() : "—"}`,
    `Quiz status: ${row.status}`,
    ""
  ];
  row.questions.forEach((question, index) => {
    lines.push(`${index + 1}. ${question}`);
    lines.push(`Answer: ${row.answers[index]?.trim() || "[UNANSWERED]"}`);
    lines.push("");
  });
  return lines.join("\n");
}

export async function sendSubmissionEmail(id: string) {
  const claimed = useLocalDb ? (() => {
    const now = new Date().toISOString();
    const stale = new Date(Date.now() - 5 * 60000).toISOString();
    const changed = localDb().prepare(`UPDATE quiz_submissions
      SET email_state = 'sending', email_claimed_at = ?, email_attempts = email_attempts + 1
      WHERE id = ? AND status <> 'in_progress' AND email_state <> 'sent'
        AND (email_state = 'pending' OR email_claimed_at < ?)
        AND (email_next_attempt_at IS NULL OR email_next_attempt_at <= ?)`)
      .run(now, id, stale, now).changes;
    return changed ? [decodeLocal(localDb().prepare("SELECT * FROM quiz_submissions WHERE id = ?").get(id))] : [];
  })() : await db()`
    UPDATE quiz_submissions
    SET email_state = 'sending', email_claimed_at = now(), email_attempts = email_attempts + 1
    WHERE id = ${id} AND status <> 'in_progress' AND email_state <> 'sent'
      AND (email_state = 'pending' OR email_claimed_at < now() - interval '5 minutes')
      AND (email_next_attempt_at IS NULL OR email_next_attempt_at <= now())
    RETURNING *`;
  if (!claimed[0]) return false;
  const row = claimed[0] as Submission;
  try {
    if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM) {
      throw new Error("RESEND_API_KEY or RESEND_FROM is not configured");
    }
    const testUrl = process.env.NODE_ENV === "development" && process.env.QUIZ_TEST_RESEND_URL;
    const endpoint = testUrl && /^http:\/\/127\.0\.0\.1:\d+\/emails$/.test(testUrl)
      ? testUrl : "https://api.resend.com/emails";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `nasheed-submission-${id}`
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM,
        to: [RECIPIENT],
        subject: `Nasheed Quiz Submission — ${row.student_name} — ${row.id.slice(0, 8).toUpperCase()}`,
        text: emailText(row)
      }),
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error(`Resend HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    if (useLocalDb) {
      localDb().prepare(`UPDATE quiz_submissions SET email_state = 'sent', email_sent_at = ?,
        email_last_error = NULL, email_next_attempt_at = NULL WHERE id = ?`)
        .run(new Date().toISOString(), id);
    } else await db()`
      UPDATE quiz_submissions SET email_state = 'sent', email_sent_at = now(),
      email_last_error = NULL, email_next_attempt_at = NULL
      WHERE id = ${id}`;
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown email error";
    const delay = Math.min(60, 2 ** Math.min(row.email_attempts, 6));
    if (useLocalDb) {
      localDb().prepare(`UPDATE quiz_submissions SET email_state = 'pending', email_last_error = ?,
        email_next_attempt_at = ? WHERE id = ?`)
        .run(message, new Date(Date.now() + delay * 60000).toISOString(), id);
    } else await db()`
      UPDATE quiz_submissions SET email_state = 'pending', email_last_error = ${message},
      email_next_attempt_at = now() + (${delay} * interval '1 minute')
      WHERE id = ${id}`;
    return false;
  }
}

export async function processEmailQueue(limit = 20) {
  const rows = useLocalDb ? localDb().prepare(`SELECT id FROM quiz_submissions
    WHERE status <> 'in_progress' AND email_state <> 'sent'
      AND (email_state = 'pending' OR email_claimed_at < ?)
      AND (email_next_attempt_at IS NULL OR email_next_attempt_at <= ?)
    ORDER BY submitted_at LIMIT ?`)
    .all(new Date(Date.now() - 5 * 60000).toISOString(), new Date().toISOString(), limit) : await db()`
    SELECT id FROM quiz_submissions
    WHERE status <> 'in_progress' AND email_state <> 'sent'
      AND (email_state = 'pending' OR email_claimed_at < now() - interval '5 minutes')
      AND (email_next_attempt_at IS NULL OR email_next_attempt_at <= now())
    ORDER BY submitted_at LIMIT ${limit}`;
  for (const row of rows) await sendSubmissionEmail(row.id as string);
  return rows.length;
}
