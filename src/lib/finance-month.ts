const EGYPT_TIME_ZONE = "Africa/Cairo";
const FINANCE_MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Month aggregation that safely ignores legacy rows with invalid date values. */
export function withdrawalMonthAggregationPipeline(): Record<string, unknown>[] {
  return [
    { $match: { $or: [{ allocationMonth: { $exists: false } }, { allocationMonth: null }] } },
    { $set: { _financeWithdrawalAt: { $convert: { input: "$withdrawalDate", to: "date", onError: null, onNull: null } } } },
    { $match: { _financeWithdrawalAt: { $type: "date" } } },
    { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$_financeWithdrawalAt", timezone: EGYPT_TIME_ZONE } } } },
    { $sort: { _id: -1 } },
  ];
}

/** Reproduces distinct-field behavior, including array elements and missing values. */
export function allocatedFinanceMonthAggregationPipeline(): Record<string, unknown>[] {
  return [
    { $unwind: { path: "$allocationMonth", preserveNullAndEmptyArrays: true } },
    { $group: { _id: "$allocationMonth" } },
  ];
}

/** Combines MongoDB month groups while tolerating legacy null or malformed values. */
export function collectAvailableFinanceMonths(
  deliveryMonths: readonly unknown[],
  withdrawalMonths: readonly unknown[],
  allocatedMonths: readonly unknown[],
  now = new Date(),
): string[] {
  const months = new Set<string>([egyptMonthKeyForDate(now)]);
  for (const row of [...deliveryMonths, ...withdrawalMonths]) {
    if (!row || typeof row !== "object" || !("_id" in row)) continue;
    const value = (row as { _id?: unknown })._id;
    if (typeof value === "string" && FINANCE_MONTH_KEY_PATTERN.test(value)) months.add(value);
  }
  for (const value of allocatedMonths) {
    if (typeof value === "string" && FINANCE_MONTH_KEY_PATTERN.test(value)) months.add(value);
  }
  return Array.from(months).sort((left, right) => right.localeCompare(left));
}

function dateParts(date: Date, timeZone = EGYPT_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

export function egyptMonthKey(date = new Date()): string {
  const parts = dateParts(date);
  return `${parts.year}-${parts.month}`;
}

export function parseFinanceMonth(value: string | null): string {
  if (value === null) return egyptMonthKey();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new Error("Invalid finance month");
  const year = Number(value.slice(0, 4));
  if (year < 2000 || year > 2100) throw new Error("Invalid finance month");
  return value;
}

/** Converts a Cairo-local first-of-month midnight to its exact UTC instant. */
function egyptMidnightUtc(year: number, monthOneBased: number): Date {
  const desiredLocalTimestamp = Date.UTC(year, monthOneBased - 1, 1, 0, 0, 0);
  let candidate = desiredLocalTimestamp;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = dateParts(new Date(candidate));
    const representedLocalTimestamp = Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second),
    );
    candidate += desiredLocalTimestamp - representedLocalTimestamp;
  }
  return new Date(candidate);
}

export function financeMonthRange(month: string): { start: Date; end: Date } {
  const validMonth = parseFinanceMonth(month);
  const year = Number(validMonth.slice(0, 4));
  const monthNumber = Number(validMonth.slice(5, 7));
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  return {
    start: egyptMidnightUtc(year, monthNumber),
    end: egyptMidnightUtc(nextYear, nextMonth),
  };
}

export function egyptMonthKeyForDate(value: Date): string {
  return egyptMonthKey(value);
}

export function isDateInFinanceMonth(value: Date, month: string): boolean {
  return egyptMonthKeyForDate(value) === parseFinanceMonth(month);
}

export function financeMonthLabel(month: string): string {
  const validMonth = parseFinanceMonth(month);
  return new Intl.DateTimeFormat("en-EG", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${validMonth}-01T12:00:00.000Z`));
}
