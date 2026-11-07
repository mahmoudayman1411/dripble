import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type EncryptedOrderAccessToken = {
  version: 1;
  keyId: string;
  nonce: string;
  ciphertext: string;
  tag: string;
};

export type AccessTokenConfigurationIssue =
  | "keyring_missing"
  | "active_key_id_missing"
  | "keyring_invalid"
  | "active_key_not_in_keyring"
  | "historical_key_missing";

export type EncryptedAccessTokenIssue = "token_invalid" | "envelope_invalid" | "integrity_check_failed";

export class AccessTokenEncryptionConfigurationError extends Error {
  readonly issue: AccessTokenConfigurationIssue;

  constructor(issue: AccessTokenConfigurationIssue) {
    super("Order access token encryption is not configured correctly.");
    this.name = "AccessTokenEncryptionConfigurationError";
    this.issue = issue;
  }
}

export class EncryptedAccessTokenError extends Error {
  readonly issue: EncryptedAccessTokenIssue;

  constructor(issue: EncryptedAccessTokenIssue = "envelope_invalid") {
    super("The stored order access capability cannot be recovered.");
    this.name = "EncryptedAccessTokenError";
    this.issue = issue;
  }
}

const KEY_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const KEY_LENGTH = 32;

function loadKeyRing() {
  const serialized = process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS;
  const activeKeyId = process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID;
  if (!serialized) throw new AccessTokenEncryptionConfigurationError("keyring_missing");
  if (serialized.length > 16_384) throw new AccessTokenEncryptionConfigurationError("keyring_invalid");
  if (!activeKeyId) throw new AccessTokenEncryptionConfigurationError("active_key_id_missing");
  if (!KEY_ID_PATTERN.test(activeKeyId)) throw new AccessTokenEncryptionConfigurationError("keyring_invalid");

  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new AccessTokenEncryptionConfigurationError("keyring_invalid");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AccessTokenEncryptionConfigurationError("keyring_invalid");
  }

  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length === 0 || entries.length > 20) throw new AccessTokenEncryptionConfigurationError("keyring_invalid");
  const keys = new Map<string, Buffer>();
  for (const [keyId, encoded] of entries) {
    if (!KEY_ID_PATTERN.test(keyId) || typeof encoded !== "string") {
      throw new AccessTokenEncryptionConfigurationError("keyring_invalid");
    }
    const key = Buffer.from(encoded, "base64url");
    if (key.length !== KEY_LENGTH || key.toString("base64url") !== encoded) {
      throw new AccessTokenEncryptionConfigurationError("keyring_invalid");
    }
    keys.set(keyId, key);
  }
  const activeKey = keys.get(activeKeyId);
  if (!activeKey) throw new AccessTokenEncryptionConfigurationError("active_key_not_in_keyring");
  return { activeKeyId, activeKey, keys };
}

function associatedData(keyId: string) {
  return Buffer.from(`dripble-order-access:v1:${keyId}`, "utf8");
}

export function encryptOrderAccessToken(token: string): EncryptedOrderAccessToken {
  if (!TOKEN_PATTERN.test(token)) throw new EncryptedAccessTokenError("token_invalid");
  const { activeKeyId, activeKey } = loadKeyRing();
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", activeKey, nonce);
  cipher.setAAD(associatedData(activeKeyId));
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return {
    version: 1,
    keyId: activeKeyId,
    nonce: nonce.toString("base64url"),
    ciphertext: ciphertext.toString("base64url"),
    tag: cipher.getAuthTag().toString("base64url"),
  };
}

export function decryptOrderAccessToken(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new EncryptedAccessTokenError();
  const envelope = value as Record<string, unknown>;
  if (
    envelope.version !== 1
    || typeof envelope.keyId !== "string" || !KEY_ID_PATTERN.test(envelope.keyId)
    || typeof envelope.nonce !== "string"
    || typeof envelope.ciphertext !== "string"
    || typeof envelope.tag !== "string"
  ) throw new EncryptedAccessTokenError("envelope_invalid");

  const { keys } = loadKeyRing();
  const key = keys.get(envelope.keyId);
  if (!key) throw new AccessTokenEncryptionConfigurationError("historical_key_missing");
  const nonce = Buffer.from(envelope.nonce, "base64url");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64url");
  const tag = Buffer.from(envelope.tag, "base64url");
  if (
    nonce.length !== 12 || nonce.toString("base64url") !== envelope.nonce
    || ciphertext.length !== 43 || ciphertext.toString("base64url") !== envelope.ciphertext
    || tag.length !== 16 || tag.toString("base64url") !== envelope.tag
  ) throw new EncryptedAccessTokenError("envelope_invalid");

  try {
    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAAD(associatedData(envelope.keyId));
    decipher.setAuthTag(tag);
    const token = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    if (!TOKEN_PATTERN.test(token)) throw new EncryptedAccessTokenError("integrity_check_failed");
    return token;
  } catch (error) {
    if (error instanceof EncryptedAccessTokenError) throw error;
    throw new EncryptedAccessTokenError("integrity_check_failed");
  }
}
