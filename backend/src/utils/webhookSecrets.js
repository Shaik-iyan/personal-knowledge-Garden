const { createCipheriv, createDecipheriv, randomBytes } = require("node:crypto");

const getWebhookEncryptionKey = (encoded = process.env.WEBHOOK_SECRET_ENCRYPTION_KEY) => {
  if (typeof encoded !== "string") {
    throw new Error("WEBHOOK_SECRET_ENCRYPTION_KEY must be configured");
  }
  const key = Buffer.from(encoded, "base64url");
  if (key.length !== 32 || key.toString("base64url") !== encoded) {
    throw new Error("WEBHOOK_SECRET_ENCRYPTION_KEY must be a 32-byte base64url key");
  }
  return key;
};

const encryptWebhookSecret = (secret, key = getWebhookEncryptionKey()) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${ciphertext.toString("base64url")}`;
};

const decryptWebhookSecret = (stored, key = getWebhookEncryptionKey()) => {
  // Existing webhook rows created before encryption retain their raw key until rotated.
  if (typeof stored !== "string" || !stored.startsWith("enc:v1:")) return stored;
  const parts = stored.split(":");
  if (parts.length !== 5) throw new Error("Stored webhook secret has an invalid format");
  const [, , encodedIv, encodedTag, encodedCiphertext] = parts;
  const iv = Buffer.from(encodedIv, "base64url");
  const tag = Buffer.from(encodedTag, "base64url");
  const ciphertext = Buffer.from(encodedCiphertext, "base64url");
  if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
    throw new Error("Stored webhook secret has invalid encrypted fields");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
};

module.exports = { decryptWebhookSecret, encryptWebhookSecret, getWebhookEncryptionKey };
