import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import {
  AccessTokenEncryptionConfigurationError,
  EncryptedAccessTokenError,
  decryptOrderAccessToken,
  encryptOrderAccessToken,
} from "../src/lib/order-access-encryption.ts";
import { createOrderRecoveryKey } from "../src/lib/order-access-client.ts";

const originalKeyring = process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS;
const originalActiveKey = process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID;
const oldKey = Buffer.alloc(32, 11).toString("base64url");
const newKey = Buffer.alloc(32, 22).toString("base64url");
const token = Buffer.alloc(32, 33).toString("base64url");

beforeEach(() => {
  process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS = JSON.stringify({ old: oldKey, current: newKey });
  process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID = "current";
});

after(() => {
  if (originalKeyring === undefined) delete process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS;
  else process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS = originalKeyring;
  if (originalActiveKey === undefined) delete process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID;
  else process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID = originalActiveKey;
});

test("AES-GCM encryption round-trips without storing the raw token", () => {
  const envelope = encryptOrderAccessToken(token);
  assert.equal(envelope.version, 1);
  assert.equal(envelope.keyId, "current");
  assert.equal(JSON.stringify(envelope).includes(token), false);
  assert.equal(decryptOrderAccessToken(envelope), token);
});

test("key rotation can decrypt old envelopes while the old key remains in the keyring", () => {
  process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID = "old";
  const oldEnvelope = encryptOrderAccessToken(token);
  process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID = "current";
  assert.equal(decryptOrderAccessToken(oldEnvelope), token);
});

test("missing, malformed, and incomplete encryption configuration fails closed", () => {
  delete process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS;
  assert.throws(() => encryptOrderAccessToken(token), (error) => error instanceof AccessTokenEncryptionConfigurationError && error.issue === "keyring_missing");

  process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS = "not-json";
  assert.throws(() => encryptOrderAccessToken(token), (error) => error instanceof AccessTokenEncryptionConfigurationError && error.issue === "keyring_invalid");

  process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS = JSON.stringify({ current: "short" });
  assert.throws(() => encryptOrderAccessToken(token), AccessTokenEncryptionConfigurationError);

  process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS = JSON.stringify({ old: oldKey });
  process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID = "missing";
  assert.throws(() => encryptOrderAccessToken(token), (error) => error instanceof AccessTokenEncryptionConfigurationError && error.issue === "active_key_not_in_keyring");
});

test("missing active key ID is distinguished without exposing key material", () => {
  delete process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID;
  assert.throws(() => encryptOrderAccessToken(token), (error) => error instanceof AccessTokenEncryptionConfigurationError && error.issue === "active_key_id_missing");
});

test("a removed historical key is reported as configuration failure", () => {
  process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID = "old";
  const oldEnvelope = encryptOrderAccessToken(token);
  process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS = JSON.stringify({ current: newKey });
  process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID = "current";
  assert.throws(() => decryptOrderAccessToken(oldEnvelope), (error) => error instanceof AccessTokenEncryptionConfigurationError && error.issue === "historical_key_missing");
});

test("tampered authenticated ciphertext is rejected", () => {
  const envelope = encryptOrderAccessToken(token);
  const position = Math.floor(envelope.ciphertext.length / 2);
  const replacement = envelope.ciphertext[position] === "A" ? "B" : "A";
  envelope.ciphertext = `${envelope.ciphertext.slice(0, position)}${replacement}${envelope.ciphertext.slice(position + 1)}`;
  assert.throws(() => decryptOrderAccessToken(envelope), (error) => error instanceof EncryptedAccessTokenError && error.issue === "integrity_check_failed");
});

test("browser recovery keys are 256-bit base64url capabilities", () => {
  const recoveryKey = createOrderRecoveryKey();
  assert.match(recoveryKey, /^[A-Za-z0-9_-]{43}$/);
});
