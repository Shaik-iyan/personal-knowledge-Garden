const https = require("node:https");
const { lookup: dnsLookup } = require("node:dns/promises");
const { isIP } = require("node:net");
const { createHmac } = require("node:crypto");
const prisma = require("../config/prisma");
const { decryptWebhookSecret, encryptWebhookSecret, getWebhookEncryptionKey } = require("../utils/webhookSecrets");

const MAX_ATTEMPTS = 8;
const BASE_RETRY_MS = 5_000;
const MAX_RETRY_MS = 60 * 60 * 1000;
const CLAIM_LEASE_MS = 2 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

const isBlockedIPv4 = (address) => {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some(value => value < 0 || value > 255)) return true;
  const [a, b, c] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113);
};

const isBlockedAddress = (address) => {
  const family = isIP(address);
  if (family === 4) return isBlockedIPv4(address);
  if (family !== 6) return true;
  const normalized = address.toLowerCase().split("%")[0];
  if (normalized.startsWith("::ffff:")) return isBlockedIPv4(normalized.slice(7));
  const firstHextet = Number.parseInt(normalized.split(":")[0] || "0", 16);
  return normalized === "::" || normalized === "::1" ||
    firstHextet < 0x2000 || firstHextet > 0x3fff ||
    normalized.startsWith("2001:db8:") || normalized.startsWith("2001:0:") ||
    normalized.startsWith("2002:") || normalized.startsWith("3fff:");
};

const resolvePublicEndpoint = async (endpoint, lookup = dnsLookup) => {
  const url = new URL(endpoint);
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.username || url.password ||
      hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new Error("Webhook endpoint must be a public HTTPS URL");
  }
  if (isIP(hostname)) {
    if (isBlockedAddress(hostname)) throw new Error("Webhook endpoint resolves to a non-public address");
    return { url, address: { address: hostname, family: isIP(hostname) } };
  }
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(entry => isBlockedAddress(entry.address))) {
    throw new Error("Webhook endpoint resolves to a non-public address");
  }
  return { url, address: addresses[0] };
};

const sendHttps = ({ url, address, headers, body, timeoutMs = REQUEST_TIMEOUT_MS }) => new Promise((resolve, reject) => {
  const request = https.request(url, {
    method: "POST",
    headers,
    timeout: timeoutMs,
    servername: url.hostname.replace(/^\[|\]$/g, ""),
    lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
  }, (response) => {
    response.resume();
    response.once("end", () => resolve({ statusCode: response.statusCode || 0 }));
  });
  request.once("timeout", () => request.destroy(new Error("Webhook request timed out")));
  request.once("error", reject);
  request.end(body);
});

const buildSignedRequest = (event, webhook, timestamp = Math.floor(Date.now() / 1000)) => {
  const body = JSON.stringify({
    id: event.id,
    type: event.eventType,
    createdAt: event.createdAt.toISOString(),
    data: event.payload,
  });
  const signature = createHmac("sha256", webhook.secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return {
    body,
    timestamp: String(timestamp),
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "PersonalKnowledgeGarden-Webhooks/1.0",
      "X-Webhook-Id": event.id,
      "X-Webhook-Event": event.eventType,
      "X-Webhook-Timestamp": String(timestamp),
      "X-Webhook-Signature": `sha256=${signature}`,
    },
  };
};

const createWebhookEngine = ({
  db = prisma,
  now = () => new Date(),
  lookup = dnsLookup,
  sendRequest = sendHttps,
  requestTimeoutMs = REQUEST_TIMEOUT_MS,
  maxAttempts = MAX_ATTEMPTS,
  baseRetryMs = BASE_RETRY_MS,
  maxRetryMs = MAX_RETRY_MS,
} = {}) => {
  const deliver = async (event) => {
    const claimed = await db.webhookEvent.updateMany({
      where: { id: event.id, status: "PENDING", attempts: event.attempts },
      data: { status: "PROCESSING", lockedAt: now(), attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) return "skipped";

    try {
      const claimedEvent = await db.webhookEvent.findUnique({
        where: { id: event.id },
        include: { webhook: true },
      });
      if (!claimedEvent?.webhook) throw new Error("Webhook was removed before delivery");
      const { url, address } = await resolvePublicEndpoint(claimedEvent.webhook.endpoint, lookup);
      const webhook = { ...claimedEvent.webhook, secret: decryptWebhookSecret(claimedEvent.webhook.secret) };
      const signed = buildSignedRequest(claimedEvent, webhook, Math.floor(now().getTime() / 1000));
      const response = await sendRequest({ url, address, headers: signed.headers, body: signed.body, timeoutMs: requestTimeoutMs });
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw new Error(`Webhook endpoint returned HTTP ${response.statusCode}`);
      }
      await db.webhookEvent.update({
        where: { id: event.id },
        data: { status: "SUCCEEDED", deliveredAt: now(), lockedAt: null, lastError: null },
      });
      return "delivered";
    } catch (error) {
      const attempts = event.attempts + 1;
      const terminal = attempts >= maxAttempts;
      const delay = Math.min(baseRetryMs * (2 ** Math.max(0, attempts - 1)), maxRetryMs);
      await db.webhookEvent.update({
        where: { id: event.id },
        data: {
          status: terminal ? "FAILED" : "PENDING",
          lockedAt: null,
          nextAttemptAt: terminal ? now() : new Date(now().getTime() + delay),
          lastError: String(error?.message || "Webhook delivery failed").slice(0, 2000),
        },
      });
      return terminal ? "failed" : "retrying";
    }
  };

  const processBatch = async ({ batchSize = 25 } = {}) => {
    const current = now();
    const expiredBefore = new Date(current.getTime() - CLAIM_LEASE_MS);
    await db.webhookEvent.updateMany({
      where: { status: "PROCESSING", lockedAt: { lt: expiredBefore }, attempts: { lt: maxAttempts } },
      data: { status: "PENDING", lockedAt: null, nextAttemptAt: current, lastError: "Delivery lease expired" },
    });
    await db.webhookEvent.updateMany({
      where: { status: "PROCESSING", lockedAt: { lt: expiredBefore }, attempts: { gte: maxAttempts } },
      data: { status: "FAILED", lockedAt: null, lastError: "Delivery lease expired after final attempt" },
    });
    const pending = await db.webhookEvent.findMany({
      where: { status: "PENDING", nextAttemptAt: { lte: current }, attempts: { lt: maxAttempts } },
      orderBy: [{ nextAttemptAt: "asc" }, { createdAt: "asc" }],
      take: batchSize,
    });
    const results = { delivered: 0, retrying: 0, failed: 0, skipped: 0 };
    for (const event of pending) results[await deliver(event)] += 1;
    return results;
  };

  return { processBatch };
};

const encryptLegacyWebhookSecrets = async (db = prisma, key = getWebhookEncryptionKey()) => {
  const webhooks = await db.webhook.findMany({ select: { id: true, secret: true } });
  let encryptedCount = 0;
  for (const webhook of webhooks) {
    if (webhook.secret.startsWith("enc:v1:")) continue;
    await db.webhook.update({
      where: { id: webhook.id },
      data: { secret: encryptWebhookSecret(webhook.secret, key) },
    });
    encryptedCount += 1;
  }
  return encryptedCount;
};

const startWebhookWorker = ({ intervalMs = 5_000, engine = createWebhookEngine() } = {}) => {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await engine.processBatch();
    } catch (error) {
      console.error("Webhook worker batch failed:", error.message);
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(tick, intervalMs);
  return () => clearInterval(timer);
};

module.exports = {
  MAX_ATTEMPTS,
  buildSignedRequest,
  createWebhookEngine,
  isBlockedAddress,
  encryptLegacyWebhookSecrets,
  resolvePublicEndpoint,
  startWebhookWorker,
};
