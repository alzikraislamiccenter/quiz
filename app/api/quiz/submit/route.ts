import { NextResponse } from "next/server";
import { currentSubmission, publicSubmission, submitQuiz } from "@/lib/quiz";
import { sendSubmissionEmail } from "@/lib/email";

export const runtime = "nodejs";

export async function POST() {
  try {
    const row = await currentSubmission();
    if (!row) return NextResponse.json({ error: "Quiz session not found." }, { status: 401 });
    if (row.status === "in_progress") await submitQuiz(row.id);
    const updated = await currentSubmission();
    if (updated && updated.status !== "in_progress") await sendSubmissionEmail(updated.id);
    return NextResponse.json({ submission: updated ? publicSubmission(updated) : null });
  } catch (error) {
    console.error("Quiz submission failed", error);
    return NextResponse.json({ error: "Submission could not be completed. Please retry." }, { status: 500 });
  }
}
