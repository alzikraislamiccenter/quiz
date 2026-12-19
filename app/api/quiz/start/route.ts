import { NextResponse } from "next/server";
import { createSubmission, publicSubmission, SESSION_COOKIE } from "@/lib/quiz";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const fields = ["studentName", "fatherName"] as const;
    const info = {} as Record<(typeof fields)[number], string>;
    for (const field of fields) {
      if (typeof body[field] !== "string" || !body[field].trim() || body[field].trim().length > 120) {
        return NextResponse.json({ error: "Enter the student and father's names (maximum 120 characters each)." }, { status: 400 });
      }
      info[field] = body[field].trim();
    }
    const { submission, token } = await createSubmission(info);
    const response = NextResponse.json(publicSubmission(submission));
    if (token) response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
      path: "/", maxAge: 60 * 60 * 24 * 30
    });
    return response;
  } catch (error) {
    console.error("Quiz start failed", error);
    if (error instanceof Error && error.message.includes("DATABASE_URL is not configured")) {
      return NextResponse.json({ error: "Quiz database is not configured. Please contact the administrator." }, { status: 503 });
    }
    return NextResponse.json({ error: "Unable to start the quiz. Please try again." }, { status: 500 });
  }
}
