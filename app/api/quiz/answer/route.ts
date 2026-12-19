import { NextResponse } from "next/server";
import { currentSubmission, saveAnswer } from "@/lib/quiz";
import { sendSubmissionEmail } from "@/lib/email";

export const runtime = "nodejs";

export async function PUT(request: Request) {
  try {
    const row = await currentSubmission();
    if (!row) return NextResponse.json({ error: "Quiz session not found." }, { status: 401 });
    const { index, answer } = await request.json();
    if (!Number.isInteger(index) || index < 0 || index >= row.questions.length ||
        typeof answer !== "string" || answer.length > 10000) {
      return NextResponse.json({ error: "Invalid answer." }, { status: 400 });
    }
    if (row.status !== "in_progress" || !(await saveAnswer(row.id, index, answer))) {
      await sendSubmissionEmail(row.id);
      return NextResponse.json({ error: "This quiz is closed. Answers can no longer be changed." }, { status: 409 });
    }
    return NextResponse.json({ saved: true });
  } catch (error) {
    console.error("Answer save failed", error);
    return NextResponse.json({ error: "Answer could not be saved." }, { status: 500 });
  }
}
