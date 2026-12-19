import { NextResponse } from "next/server";
import { currentSubmission, publicSubmission } from "@/lib/quiz";
import { sendSubmissionEmail } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const row = await currentSubmission();
    if (!row) return NextResponse.json({ submission: null });
    if (row.status !== "in_progress" && row.email_state !== "sent") await sendSubmissionEmail(row.id);
    return NextResponse.json({ submission: publicSubmission(row) });
  } catch (error) {
    console.error("Quiz state failed", error);
    return NextResponse.json({ error: "Unable to load your quiz." }, { status: 500 });
  }
}
