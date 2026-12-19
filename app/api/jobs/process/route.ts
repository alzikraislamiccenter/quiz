import { NextResponse } from "next/server";
import { expireDue } from "@/lib/quiz";
import { processEmailQueue } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const expired = await expireDue();
    const emailsProcessed = await processEmailQueue();
    return NextResponse.json({ expired, emailsProcessed });
  } catch (error) {
    console.error("Background processing failed", error);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
