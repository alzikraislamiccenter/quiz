import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { questions, QUIZ_DURATION_MINUTES } from "@/config/questions";
import { db, type Submission } from "@/lib/db";
import { decodeLocal, localDb, useLocalDb } from "@/lib/local-db";

export const SESSION_COOKIE = "nasheed_quiz_session";

function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function currentSubmission(): Promise<Submission | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const row = useLocalDb
    ? (() => { const found = localDb().prepare("SELECT * FROM quiz_submissions WHERE session_token_hash = ?").get(hashToken(token)); return found ? decodeLocal(found) : null; })()
    : (await db()`SELECT * FROM quiz_submissions WHERE session_token_hash = ${hashToken(token)} LIMIT 1`)[0] as Submission | undefined;
  if (!row) return null;
  if (row.status === "in_progress" && new Date(row.expires_at).getTime() <= Date.now()) {
    await expireOne(row.id);
    if (useLocalDb) return decodeLocal(localDb().prepare("SELECT * FROM quiz_submissions WHERE id = ?").get(row.id));
    const updated = await db()`SELECT * FROM quiz_submissions WHERE id = ${row.id}`;
    return updated[0] as Submission;
  }
  return row;
}

export async function createSubmission(info: {
  studentName: string; fatherName: string;
}) {
  const existing = await currentSubmission();
  if (existing) return { submission: existing, token: null };
  const token = randomBytes(32).toString("hex");
  const id = randomUUID();
  const answers = questions.map(() => "");
  if (useLocalDb) {
    const started = new Date();
    const expires = new Date(started.getTime() + QUIZ_DURATION_MINUTES * 60000);
    localDb().prepare(`INSERT INTO quiz_submissions
      (id, session_token_hash, student_name, father_name, questions, answers, started_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, hashToken(token), info.studentName, info.fatherName,
        JSON.stringify(questions), JSON.stringify(answers), started.toISOString(), expires.toISOString());
    return { submission: decodeLocal(localDb().prepare("SELECT * FROM quiz_submissions WHERE id = ?").get(id)), token };
  }
  const rows = await db()`
    INSERT INTO quiz_submissions (
      id, session_token_hash, student_name, father_name, class_name, roll_number,
      contact_number, questions, answers, expires_at
    ) VALUES (
      ${id}, ${hashToken(token)}, ${info.studentName}, ${info.fatherName},
      ${""}, ${""}, ${""},
      ${db().json(questions)}, ${db().json(answers)},
      now() + (${QUIZ_DURATION_MINUTES} * interval '1 minute')
    ) RETURNING *`;
  return { submission: rows[0] as Submission, token };
}

export async function expireOne(id: string) {
  if (useLocalDb) {
    const now = new Date().toISOString();
    return localDb().prepare(`UPDATE quiz_submissions SET status = 'expired', submitted_at = ?, email_next_attempt_at = ?
      WHERE id = ? AND status = 'in_progress' AND expires_at <= ?`).run(now, now, id, now).changes > 0;
  }
  const rows = await db()`
    UPDATE quiz_submissions SET status = 'expired', submitted_at = now(), email_next_attempt_at = now()
    WHERE id = ${id} AND status = 'in_progress' AND expires_at <= now()
    RETURNING id`;
  return rows.length > 0;
}

export async function expireDue(limit = 100) {
  if (useLocalDb) {
    const now = new Date().toISOString();
    return localDb().prepare(`UPDATE quiz_submissions SET status = 'expired', submitted_at = ?, email_next_attempt_at = ?
      WHERE id IN (SELECT id FROM quiz_submissions WHERE status = 'in_progress' AND expires_at <= ? ORDER BY expires_at LIMIT ?)`)
      .run(now, now, now, limit).changes;
  }
  const rows = await db()`
    UPDATE quiz_submissions SET status = 'expired', submitted_at = now(), email_next_attempt_at = now()
    WHERE id IN (
      SELECT id FROM quiz_submissions
      WHERE status = 'in_progress' AND expires_at <= now()
      ORDER BY expires_at LIMIT ${limit} FOR UPDATE SKIP LOCKED
    ) RETURNING id`;
  return rows.length;
}

export async function saveAnswer(id: string, index: number, answer: string) {
  if (useLocalDb) {
    const updated = localDb().prepare(`UPDATE quiz_submissions SET answers = json_set(answers, ?, ?)
      WHERE id = ? AND status = 'in_progress' AND expires_at > ? AND json_array_length(questions) > ?`)
      .run(`$[${index}]`, answer, id, new Date().toISOString(), index).changes > 0;
    if (!updated) await expireOne(id);
    return updated;
  }
  const rows = await db()`
    UPDATE quiz_submissions
    SET answers = jsonb_set(answers, ARRAY[${index.toString()}], ${JSON.stringify(answer)}::jsonb)
    WHERE id = ${id} AND status = 'in_progress' AND expires_at > now()
      AND jsonb_array_length(questions) > ${index}
    RETURNING id`;
  if (!rows.length) await expireOne(id);
  return rows.length > 0;
}

export async function submitQuiz(id: string) {
  if (useLocalDb) {
    const now = new Date().toISOString();
    const updated = localDb().prepare(`UPDATE quiz_submissions SET status = 'submitted', submitted_at = ?, email_next_attempt_at = ?
      WHERE id = ? AND status = 'in_progress' AND expires_at > ?`).run(now, now, id, now).changes > 0;
    if (!updated) await expireOne(id);
    return updated;
  }
  const rows = await db()`
    UPDATE quiz_submissions
    SET status = 'submitted', submitted_at = now(), email_next_attempt_at = now()
    WHERE id = ${id} AND status = 'in_progress' AND expires_at > now()
    RETURNING id`;
  if (!rows.length) await expireOne(id);
  return rows.length > 0;
}

export function publicSubmission(row: Submission) {
  return {
    studentName: row.student_name,
    fatherName: row.father_name,
    questions: row.questions,
    answers: row.answers,
    startedAt: row.started_at,
    expiresAt: row.expires_at,
    submittedAt: row.submitted_at,
    status: row.status,
    emailState: row.email_state
  };
}
