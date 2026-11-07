export type PartnerNumber = 1 | 2 | 3;

/** Unique only for keyed requests; legacy rows without keys remain indexable. */
export const PARTNER_WITHDRAWAL_IDEMPOTENCY_INDEX_OPTIONS = {
  unique: true,
  partialFilterExpression: { idempotencyKey: { $type: "string" } },
  name: "partner_withdrawal_idempotency_string_unique",
} as const;

export const PARTNER_NAMES: Record<PartnerNumber, string> = {
  1: "Mahmoud",
  2: "Khaled",
  3: "Ziad",
};

export function isPartnerNumber(value: unknown): value is PartnerNumber {
  return value === 1 || value === 2 || value === 3;
}

export type PartnerBalanceCents = {
  partnerNumber: PartnerNumber;
  partnerName: string;
  profitShareCents: number;
  totalWithdrawalsCents: number;
  remainingShareCents: number;
};

/**
 * Withdrawals are measured against one month's allocation. A negative share or
 * historical withdrawal above that allocation leaves no available balance.
 */
export function calculatePartnerBalancesCents(
  profitSharesCents: readonly number[],
  withdrawals: readonly { partnerNumber: PartnerNumber; amountCents: number }[],
): PartnerBalanceCents[] {
  if (profitSharesCents.length !== 3 || profitSharesCents.some((value) => !Number.isSafeInteger(value))) {
    throw new Error("Invalid partner profit shares");
  }

  const totals: Record<PartnerNumber, number> = { 1: 0, 2: 0, 3: 0 };
  for (const withdrawal of withdrawals) {
    if (!Number.isSafeInteger(withdrawal.amountCents) || withdrawal.amountCents <= 0) {
      throw new Error("Invalid withdrawal amount");
    }
    const nextTotal = totals[withdrawal.partnerNumber] + withdrawal.amountCents;
    if (!Number.isSafeInteger(nextTotal)) throw new Error("Withdrawal totals exceed safe integer precision");
    totals[withdrawal.partnerNumber] = nextTotal;
  }

  return ([1, 2, 3] as const).map((partnerNumber, index) => {
    const profitShareCents = profitSharesCents[index];
    const totalWithdrawalsCents = totals[partnerNumber];
    return {
      partnerNumber,
      partnerName: PARTNER_NAMES[partnerNumber],
      profitShareCents,
      totalWithdrawalsCents,
      remainingShareCents: Math.max(0, profitShareCents - totalWithdrawalsCents),
    };
  });
}

/** Split profit into four 25% portions, assigning remainder cents in order. */
export function splitProfitFourWaysCents(profitCents: number): [number, number, number, number] {
  if (!Number.isSafeInteger(profitCents)) throw new Error("Invalid profit amount");
  const base = Math.trunc(profitCents / 4);
  const remainder = profitCents - base * 4;
  const portions: [number, number, number, number] = [base, base, base, base];
  for (let index = 0; index < Math.abs(remainder); index += 1) portions[index] += Math.sign(remainder);
  return portions;
}

export type IdempotencyDecision = "new" | "replay" | "conflict";

/** Decides whether a key is unused, a safe replay, or reused for other input. */
export function decideIdempotency(existingRequestHash: string | null, requestHash: string): IdempotencyDecision {
  if (existingRequestHash === null) return "new";
  return existingRequestHash === requestHash ? "replay" : "conflict";
}

