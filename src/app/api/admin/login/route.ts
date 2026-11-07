import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  allowAdminLoginAttempt,
  createAdminSession,
  verifyAdminEmail,
  verifyAdminPassword,
} from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!(await allowAdminLoginAttempt(request))) {
      return NextResponse.json({ success: false, error: "Unable to sign in right now. Try again later." }, { status: 429, headers: { "Cache-Control": "no-store" } });
    }

    const body: unknown = await request.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Invalid email or password." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }
    const { email, password } = body as { email?: unknown; password?: unknown };
    if (
      typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || typeof password !== "string" || password.length < 1 || password.length > 1024
    ) {
      return NextResponse.json({ success: false, error: "Invalid email or password." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }

    const emailMatches = verifyAdminEmail(email);
    const passwordMatches = await verifyAdminPassword(password);
    if (!emailMatches || !passwordMatches) {
      return NextResponse.json({ success: false, error: "Invalid email or password." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }

    const { token } = await createAdminSession();
    const response = NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
    });
    return response;
  } catch {
    return NextResponse.json({ success: false, error: "Unable to sign in right now. Try again later." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
