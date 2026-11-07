import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { Filter } from "mongodb";
import { getMongoClient } from "@/lib/mongodb";
import { authorizeAdminApi } from "@/lib/admin-auth";
import { financeMonthRange, isDateInFinanceMonth, parseFinanceMonth } from "@/lib/finance-month";
import {
  decideIdempotency,
  isPartnerNumber,
  type PartnerNumber,
} from "@/lib/partner-withdrawal-rules";
import {
  ensurePartnerWithdrawalInfrastructure,
  getPartnerWithdrawalsCollection,
  getWithdrawalGuardCollection,
  loadPartnerProfitSummary,
  serializePartnerWithdrawal,
  type PartnerWithdrawalDocument,
} from "@/lib/partner-withdrawals";

export const runtime = "nodejs";

function one(params: URLSearchParams, name: string) {
  const values = params.getAll(name);
  if (values.length > 1) throw new Error("Repeated query parameter");
  return values[0] ?? null;
}

function positiveInteger(value: string | null, fallback: number, max: number) {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) throw new Error("Invalid pagination");
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) throw new Error("Invalid pagination");
  return parsed;
}

function dateOnly(value: string | null) {
  if (value === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Invalid date");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Invalid date");
  return date;
}

export async function GET(request: Request) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  try {
    const params = new URL(request.url).searchParams;
    if (Array.from(params.keys()).some((key) => !["page", "limit", "partner", "from", "to", "month"].includes(key))) {
      throw new Error("Invalid query");
    }
    const page = positiveInteger(one(params, "page"), 1, 100_000);
    const limit = positiveInteger(one(params, "limit"), 10, 100);
    const partnerValue = one(params, "partner");
    const from = dateOnly(one(params, "from"));
    const to = dateOnly(one(params, "to"));
    const monthValue = one(params, "month");
    const month = monthValue === null ? null : parseFinanceMonth(monthValue);
    if (partnerValue !== null && !isPartnerNumber(Number(partnerValue))) throw new Error("Invalid partner");
    if (from && to && from > to) throw new Error("Invalid date range");

    const conditions: Filter<PartnerWithdrawalDocument>[] = [];
    if (partnerValue !== null) conditions.push({ partnerNumber: Number(partnerValue) as PartnerNumber });
    if (month) {
      const { start, end } = financeMonthRange(month);
      conditions.push({ $or: [
        { allocationMonth: month },
        { allocationMonth: { $exists: false }, withdrawalDate: { $gte: start, $lt: end } },
        { allocationMonth: null, withdrawalDate: { $gte: start, $lt: end } },
      ] });
    }
    if (from || to) {
      const range: { $gte?: Date; $lt?: Date } = {};
      if (from) range.$gte = from;
      if (to) {
        const end = new Date(to);
        end.setUTCDate(end.getUTCDate() + 1);
        range.$lt = end;
      }
      conditions.push({ withdrawalDate: range });
    }
    const filter: Filter<PartnerWithdrawalDocument> = conditions.length > 1 ? { $and: conditions } : conditions[0] ?? {};

    await ensurePartnerWithdrawalInfrastructure();
    const withdrawals = await getPartnerWithdrawalsCollection();
    const [total, entries] = await Promise.all([
      withdrawals.countDocuments(filter),
      withdrawals.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    ]);
    return NextResponse.json({
      success: true,
      data: entries.map(serializePartnerWithdrawal),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && /^(Invalid |Repeated )/.test(error.message)) {
      return NextResponse.json({ success: false, error: "Invalid withdrawal query parameters." }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: "Unable to load partner withdrawals." }, { status: 500 });
  }
}

function parseBody(value: unknown): {
  partnerNumber: PartnerNumber;
  amountCents: number;
  withdrawalDate: Date;
  allocationMonth: string;
  notes?: string;
  idempotencyKey: string;
} | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some((key) => !["partnerNumber", "amount", "withdrawalDate", "allocationMonth", "notes", "idempotencyKey"].includes(key))) return null;
  if (!isPartnerNumber(body.partnerNumber)) return null;
  if (typeof body.amount !== "number" || !Number.isFinite(body.amount) || body.amount <= 0) return null;
  const amountCents = Math.round(body.amount * 100);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || Math.abs(body.amount * 100 - amountCents) > 1e-7) return null;
  if (typeof body.withdrawalDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.withdrawalDate)) return null;
  const withdrawalDate = new Date(`${body.withdrawalDate}T00:00:00.000Z`);
  if (!Number.isFinite(withdrawalDate.getTime()) || withdrawalDate.toISOString().slice(0, 10) !== body.withdrawalDate) return null;
  let allocationMonth: string;
  try {
    allocationMonth = parseFinanceMonth(typeof body.allocationMonth === "string" ? body.allocationMonth : null);
  } catch {
    return null;
  }
  if (!isDateInFinanceMonth(withdrawalDate, allocationMonth)) return null;
  if (typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,100}$/.test(body.idempotencyKey)) return null;

  let notes: string | undefined;
  if (body.notes !== undefined) {
    if (typeof body.notes !== "string" || body.notes.length > 500) return null;
    notes = body.notes.trim() || undefined;
    if (notes && notes.length > 500) return null;
  }

  return {
    partnerNumber: body.partnerNumber,
    amountCents,
    withdrawalDate,
    allocationMonth,
    ...(notes ? { notes } : {}),
    idempotencyKey: body.idempotencyKey,
  };
}

function hashRequest(input: ReturnType<typeof parseBody> extends infer T ? Exclude<T, null> : never) {
  return createHash("sha256").update(JSON.stringify({
    partnerNumber: input.partnerNumber,
    amountCents: input.amountCents,
    withdrawalDate: input.withdrawalDate.toISOString(),
    allocationMonth: input.allocationMonth,
    notes: input.notes ?? null,
  })).digest("hex");
}

function transactionUnsupported(error: unknown): boolean {
  return typeof error === "object" && error !== null && (
    ("code" in error && error.code === 20) ||
    ("message" in error && typeof error.message === "string" && /transaction numbers are only allowed|does not support transactions/i.test(error.message))
  );
}

function safeEntryFromDocument(document: PartnerWithdrawalDocument) {
  return serializePartnerWithdrawal(document);
}

export async function POST(request: Request) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  let input: ReturnType<typeof parseBody>;
  try {
    input = parseBody(await request.json());
  } catch {
    input = null;
  }
  if (!input) {
    return NextResponse.json({ success: false, error: "Invalid withdrawal details." }, { status: 400 });
  }

  const requestHash = hashRequest(input);
  try {
    await ensurePartnerWithdrawalInfrastructure();
    const mongo = await getMongoClient();
    const withdrawals = await getPartnerWithdrawalsCollection();
    const guards = await getWithdrawalGuardCollection();
    const session = mongo.startSession();
    let outcome:
      | { kind: "created" | "replay"; entry: ReturnType<typeof safeEntryFromDocument> }
      | { kind: "conflict" }
      | { kind: "insufficient" }
      | undefined;

    try {
      await session.withTransaction(async () => {
        const existing = await withdrawals.findOne({ idempotencyKey: input.idempotencyKey }, { session });
        const decision = decideIdempotency(existing?.requestHash ?? null, requestHash);
        if (decision === "replay" && existing) {
          outcome = { kind: "replay", entry: safeEntryFromDocument(existing) };
          return;
        }
        if (decision === "conflict") {
          outcome = { kind: "conflict" };
          return;
        }

        const guardUpdate = await guards.updateOne(
          { _id: "partner-withdrawal-serialization" },
          { $inc: { sequence: 1 } },
          { session },
        );
        if (guardUpdate.matchedCount !== 1) throw new Error("Withdrawal serialization guard is unavailable");

        const profit = await loadPartnerProfitSummary(input.allocationMonth, session);
        const partnerBalance = profit.partners.find((partner) => partner.partner === input.partnerNumber);
        const availableCents = partnerBalance ? Math.round(partnerBalance.remainingShare * 100) : 0;
        if (input.amountCents > availableCents) {
          outcome = { kind: "insufficient" };
          return;
        }

        const document: PartnerWithdrawalDocument = {
          partnerNumber: input.partnerNumber,
          amountCents: input.amountCents,
          withdrawalDate: input.withdrawalDate,
          allocationMonth: input.allocationMonth,
          ...(input.notes ? { notes: input.notes } : {}),
          idempotencyKey: input.idempotencyKey,
          requestHash,
          createdAt: new Date(),
          createdBy: "primary",
        };
        await withdrawals.insertOne(document, { session });
        outcome = { kind: "created", entry: safeEntryFromDocument(document) };
      }, {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary",
      });
    } finally {
      await session.endSession();
    }

    if (!outcome) throw new Error("Withdrawal transaction did not complete");
    if (outcome.kind === "conflict") {
      return NextResponse.json({ success: false, error: "Idempotency key was already used for different withdrawal details." }, { status: 409 });
    }
    if (outcome.kind === "insufficient") {
      return NextResponse.json({ success: false, error: "Withdrawal exceeds the partner's available share." }, { status: 409 });
    }
    return NextResponse.json({ success: true, data: outcome.entry, duplicate: outcome.kind === "replay" }, {
      status: outcome.kind === "created" ? 201 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (transactionUnsupported(error)) {
      return NextResponse.json({ success: false, error: "Withdrawal storage requires MongoDB transaction support; no withdrawal was recorded." }, { status: 503 });
    }
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      return NextResponse.json({ success: false, error: "Withdrawal request conflicts with an existing request." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "Withdrawal serialization guard is unavailable") {
      return NextResponse.json({ success: false, error: "Withdrawal service is temporarily unavailable." }, { status: 503 });
    }
    return NextResponse.json({ success: false, error: "Unable to record partner withdrawal." }, { status: 500 });
  }
}

