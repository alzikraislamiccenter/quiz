import { NextResponse } from "next/server";
import { setAdminCookie, verifyAdminPassword } from "@/lib/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { password } = await request.json();
    if (typeof password !== "string") return NextResponse.json({ error: "Password required." }, { status: 400 });
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!(await verifyAdminPassword(password, ip))) {
      return NextResponse.json({ error: "Incorrect password or too many attempts. Try again later." }, { status: 401 });
    }
    await setAdminCookie();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin login failed", error);
    return NextResponse.json({ error: "Unable to sign in." }, { status: 500 });
  }
}
