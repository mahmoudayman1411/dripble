import { NextResponse } from "next/server";
import { getPublicStoreSettings } from "@/lib/store-settings";

export const runtime = "nodejs";

export async function GET() {
  try {
    const data = await getPublicStoreSettings();
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to load store settings." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
