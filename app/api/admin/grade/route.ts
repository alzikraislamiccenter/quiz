import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { localDb, useLocalDb } from "@/lib/local-db";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id, marks } = await request.json();
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id) || !Number.isInteger(marks) || marks < 0 || marks > 20) {
      return NextResponse.json({ error: "Marks must be a whole number from 0 to 20." }, { status: 400 });
    }
    const updated = useLocalDb
      ? localDb().prepare("UPDATE quiz_submissions SET marks = ? WHERE id = ? AND status <> 'in_progress'").run(marks, id).changes > 0
      : (await db()`UPDATE quiz_submissions SET marks = ${marks} WHERE id = ${id} AND status <> 'in_progress' RETURNING id`).length > 0;
    if (!updated) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Grading failed", error);
    return NextResponse.json({ error: "Unable to save marks." }, { status: 500 });
  }
}
