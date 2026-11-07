import assert from "node:assert/strict";
import test from "node:test";
import { calculatePartnerBalancesCents, decideIdempotency } from "../src/lib/partner-withdrawal-rules.ts";

test("exact balance and cent precision", () => {
  const [partner] = calculatePartnerBalancesCents([12_345, 10_000, 0], [
    { partnerNumber: 1, amountCents: 12_345 },
  ]);
  assert.equal(partner.totalWithdrawalsCents, 12_345);
  assert.equal(partner.remainingShareCents, 0);
});

test("exceeding a share never creates negative available balance", () => {
  const [partner] = calculatePartnerBalancesCents([1_000, 0, 0], [
    { partnerNumber: 1, amountCents: 1_001 },
  ]);
  assert.equal(partner.remainingShareCents, 0);
});

test("idempotency distinguishes new, replayed, and conflicting requests", () => {
  assert.equal(decideIdempotency(null, "hash-a"), "new");
  assert.equal(decideIdempotency("hash-a", "hash-a"), "replay");
  assert.equal(decideIdempotency("hash-a", "hash-b"), "conflict");
});

test("fractional EGP arithmetic remains exact in integer cents", () => {
  const [partner] = calculatePartnerBalancesCents([10_001, 0, 0], [
    { partnerNumber: 1, amountCents: 3_333 },
  ]);
  assert.equal(partner.remainingShareCents, 6_668);
});

