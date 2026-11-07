import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import { getAdminStoreSettings, updateStoreSettings, validateStoreSettingsPatch } from "@/lib/store-settings";

export const runtime = "nodejs";

export async function GET() {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  try {
    const data = await getAdminStoreSettings();
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to load store settings." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export async function PATCH(request: Request) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Request body must be valid JSON." }, { status: 400 });
  }

  const validation = validateStoreSettingsPatch(input);
  if (!validation.valid) return NextResponse.json({ success: false, error: validation.error }, { status: 400 });

  try {
    const data = await updateStoreSettings(validation.fields);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to update store settings." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
