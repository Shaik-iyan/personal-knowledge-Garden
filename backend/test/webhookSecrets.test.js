const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { decryptWebhookSecret, encryptWebhookSecret, getWebhookEncryptionKey } = require("../src/utils/webhookSecrets");
const { encryptLegacyWebhookSecrets } = require("../src/services/webhookEngine");

test("webhook secrets encrypt and decrypt with authenticated AES-GCM", () => {
  const key = randomBytes(32);
  const secret = "webhook-signing-secret";
  const encrypted = encryptWebhookSecret(secret, key);
  assert.match(encrypted, /^enc:v1:/);
  assert.equal(encrypted.includes(secret), false);
  assert.equal(decryptWebhookSecret(encrypted, key), secret);
});

test("tampered encrypted webhook secrets fail authentication", () => {
  const key = randomBytes(32);
  const encrypted = encryptWebhookSecret("secret", key);
  const parts = encrypted.split(":");
  parts[4] = `${parts[4].slice(0, -1)}${parts[4].endsWith("a") ? "b" : "a"}`;
  assert.throws(() => decryptWebhookSecret(parts.join(":"), key));
});

test("legacy plaintext webhook secrets remain readable during rollout", () => {
  assert.equal(decryptWebhookSecret("legacy-secret", randomBytes(32)), "legacy-secret");
});

test("webhook encryption key must be canonical base64url encoding of 32 bytes", () => {
  const encoded = randomBytes(32).toString("base64url");
  assert.equal(getWebhookEncryptionKey(encoded).length, 32);
  assert.throws(() => getWebhookEncryptionKey("too-short"), /32-byte base64url key/);
});

test("startup conversion encrypts legacy webhook secrets and skips encrypted rows", async () => {
  const key = randomBytes(32);
  const updates = [];
  const db = {
    webhook: {
      findMany: async () => [
        { id: "legacy", secret: "old-plaintext-secret" },
        { id: "already-encrypted", secret: encryptWebhookSecret("current-secret", key) },
      ],
      update: async args => { updates.push(args); return args; },
    },
  };
  assert.equal(await encryptLegacyWebhookSecrets(db, key), 1);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].where.id, "legacy");
  assert.equal(decryptWebhookSecret(updates[0].data.secret, key), "old-plaintext-secret");
});
