import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import { getMongoClient } from "@/lib/mongodb";
import { amountToCents, readCashSummary, recordCashMovement, CashMovementConflict, type CashEntryType, type CashLedgerEntry } from "@/lib/cash-ledger";

export const runtime = "nodejs";

function dbName() { return process.env.MONGODB_DB; }

export async function GET(request: Request) {
  const auth = await authorizeAdminApi();
  if (auth.response) return auth.response;
  try {
    const name = dbName();
    if (!name) throw new Error("Database unavailable");
    const db = (await getMongoClient()).db(name);
    const ledger = await import("@/lib/cash-ledger").then(({ ensureCashLedger }) => ensureCashLedger(db));
    const page = Math.max(1, Number(new URL(request.url).searchParams.get("page") ?? 1));
    if (!Number.isSafeInteger(page) || page > 100000) return NextResponse.json({ success: false, error: "Invalid page." }, { status: 400 });
    const [summary, total, entries] = await Promise.all([
      readCashSummary(db), ledger.countDocuments(), ledger.find({}, { projection: { idempotencyKey: 0 } }).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 15).limit(15).toArray(),
    ]);
    return NextResponse.json({ success: true, summary, entries, pagination: { total, page, limit: 15, totalPages: Math.ceil(total / 15) } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to load cash ledger." }, { status: 500 });
  }
}

type Input = { type: CashEntryType; amount: number; direction?: "in" | "out"; description: string; date?: string; notes?: string; idempotencyKey: string };
export async function POST(request: Request) {
  const auth = await authorizeAdminApi();
  if (auth.response) return auth.response;
  try {
    const body = await request.json() as Partial<Input>;
    const allowed = ["type", "amount", "direction", "description", "date", "notes", "idempotencyKey"];
    if (!body || typeof body !== "object" || Object.keys(body).some((key) => !allowed.includes(key))) return NextResponse.json({ success: false, error: "Invalid cash movement." }, { status: 400 });
    const types: CashEntryType[] = ["opening_balance", "inventory_purchase", "withdrawal", "operating_expense", "manual_adjustment"];
    const cents = amountToCents(body.amount);
    if (!types.includes(body.type as CashEntryType) || cents === null || typeof body.description !== "string" || !body.description.trim() || body.description.trim().length > 300 || typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,100}$/.test(body.idempotencyKey)) return NextResponse.json({ success: false, error: "Invalid cash movement details." }, { status: 400 });
    if (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > 500)) return NextResponse.json({ success: false, error: "Notes must be 500 characters or fewer." }, { status: 400 });
    if (body.type === "manual_adjustment" && (!body.notes?.trim() || (body.direction !== "in" && body.direction !== "out"))) return NextResponse.json({ success: false, error: "Manual adjustments require a direction and reason." }, { status: 400 });
    if (body.type !== "manual_adjustment" && body.direction !== undefined) return NextResponse.json({ success: false, error: "Invalid cash movement direction." }, { status: 400 });
    const direction = body.type === "opening_balance" ? "in" : body.type === "manual_adjustment" ? body.direction! : "out";
    const date = body.date ? new Date(body.date) : new Date();
    if (Number.isNaN(date.getTime())) return NextResponse.json({ success: false, error: "Invalid movement date." }, { status: 400 });
    const name = dbName();
    if (!name) throw new Error("Database unavailable");
    const db = (await getMongoClient()).db(name);
    const entry: CashLedgerEntry = { type: body.type as CashEntryType, amountCents: cents, direction, description: body.description.trim(), createdAt: date, actor: auth.session.adminId, idempotencyKey: body.idempotencyKey, ...(body.notes?.trim() ? { notes: body.notes.trim() } : {}) };
    await recordCashMovement(db, entry);
    return NextResponse.json({ success: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof CashMovementConflict) return NextResponse.json({ success: false, error: error.reason === "insufficient_funds" ? "Cash movement exceeds available balance." : error.reason === "opening_exists" ? "Opening balance has already been recorded." : "This movement was already recorded." }, { status: 409 });
    if (typeof error === "object" && error !== null && (("code" in error && error.code === 20) || ("message" in error && typeof error.message === "string" && /transaction numbers are only allowed|does not support transactions/i.test(error.message)))) return NextResponse.json({ success: false, error: "Cash management requires MongoDB transaction support." }, { status: 503 });
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) return NextResponse.json({ success: false, error: "This movement was already recorded." }, { status: 409 });
    return NextResponse.json({ success: false, error: "Unable to record cash movement." }, { status: 500 });
  }
}
