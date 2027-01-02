const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmac, randomBytes } = require("node:crypto");
process.env.WEBHOOK_SECRET_ENCRYPTION_KEY = randomBytes(32).toString("base64url");
const {
  buildSignedRequest,
  createWebhookEngine,
  isBlockedAddress,
  resolvePublicEndpoint,
} = require("../src/services/webhookEngine");

const eventFixture = () => ({
  id: "30000000-0000-4000-8000-000000000001",
  webhookId: "40000000-0000-4000-8000-000000000001",
  eventType: "note.created",
  payload: { note: { id: "note-1", title: "Hello" } },
  createdAt: new Date("2027-01-02T00:00:00.000Z"),
  attempts: 0,
  status: "PENDING",
  nextAttemptAt: new Date("2027-01-02T00:00:00.000Z"),
});

const makeDb = (event = eventFixture()) => {
  const state = { ...event };
  const webhook = {
    id: event.webhookId,
    endpoint: "https://hooks.example.com/events",
    secret: "test-secret",
    eventTypes: ["note.created"],
  };
  const db = {
    webhookEvent: {
      updateMany: async ({ where, data }) => {
        if (where.status === "PROCESSING") return { count: 0 };
        if (state.id !== where.id || state.status !== where.status || state.attempts !== where.attempts) return { count: 0 };
        if (data.status === "PROCESSING") {
          state.status = data.status;
          state.lockedAt = data.lockedAt;
          state.attempts += data.attempts.increment;
        }
        return { count: 1 };
      },
      findMany: async () => state.status === "PENDING" ? [{ ...state }] : [],
      findUnique: async () => ({ ...state, webhook }),
      update: async ({ data }) => { Object.assign(state, data); return { ...state }; },
    },
  };
  return { db, state };
};

test("signed delivery includes a verifiable timestamped HMAC", () => {
  const event = eventFixture();
  const webhook = { secret: "test-secret" };
  const signed = buildSignedRequest(event, webhook, 12345);
  const expected = createHmac("sha256", webhook.secret).update(`12345.${signed.body}`).digest("hex");

  assert.equal(signed.headers["X-Webhook-Timestamp"], "12345");
  assert.equal(signed.headers["X-Webhook-Signature"], `sha256=${expected}`);
  assert.deepEqual(JSON.parse(signed.body), {
    id: event.id,
    type: event.eventType,
    createdAt: event.createdAt.toISOString(),
    data: event.payload,
  });
});

test("delivery succeeds on a 2xx response and marks the event delivered", async () => {
  const { db, state } = makeDb();
  let outgoing;
  const engine = createWebhookEngine({
    db,
    now: () => new Date("2027-01-02T00:00:10.000Z"),
    lookup: async () => [{ address: "93.184.216.34", family: 4 }],
    sendRequest: async request => { outgoing = request; return { statusCode: 202 }; },
  });

  assert.deepEqual(await engine.processBatch(), { delivered: 1, retrying: 0, failed: 0, skipped: 0 });
  assert.equal(state.status, "SUCCEEDED");
  assert.equal(state.attempts, 1);
  assert.ok(state.deliveredAt instanceof Date);
  assert.match(outgoing.headers["X-Webhook-Signature"], /^sha256=[a-f0-9]{64}$/);
});

test("non-2xx delivery is rescheduled with exponential backoff", async () => {
  const { db, state } = makeDb();
  const current = new Date("2027-01-02T00:00:10.000Z");
  const engine = createWebhookEngine({
    db,
    now: () => current,
    lookup: async () => [{ address: "93.184.216.34", family: 4 }],
    sendRequest: async () => ({ statusCode: 503 }),
    baseRetryMs: 100,
  });

  assert.deepEqual(await engine.processBatch(), { delivered: 0, retrying: 1, failed: 0, skipped: 0 });
  assert.equal(state.status, "PENDING");
  assert.equal(state.nextAttemptAt.getTime(), current.getTime() + 100);
  assert.equal(state.lastError, "Webhook endpoint returned HTTP 503");
});

test("delivery stops retrying after the configured attempt limit", async () => {
  const { db, state } = makeDb();
  const engine = createWebhookEngine({
    db,
    lookup: async () => [{ address: "93.184.216.34", family: 4 }],
    sendRequest: async () => ({ statusCode: 500 }),
    maxAttempts: 1,
  });

  assert.deepEqual(await engine.processBatch(), { delivered: 0, retrying: 0, failed: 1, skipped: 0 });
  assert.equal(state.status, "FAILED");
  assert.equal(state.attempts, 1);
});

test("private destination addresses are blocked", async () => {
  assert.equal(isBlockedAddress("127.0.0.1"), true);
  assert.equal(isBlockedAddress("10.2.3.4"), true);
  assert.equal(isBlockedAddress("100.64.0.1"), true);
  assert.equal(isBlockedAddress("::1"), true);
  assert.equal(isBlockedAddress("2002:7f00:1::"), true);
  assert.equal(isBlockedAddress("2001:0:4136:e378:8000:63bf:3fff:fdd2"), true);
  assert.equal(isBlockedAddress("93.184.216.34"), false);
  await assert.rejects(
    resolvePublicEndpoint("https://hooks.example.com", async () => [{ address: "192.168.1.10", family: 4 }]),
    /non-public address/,
  );
});

test("public IPv6 literal endpoints are normalized before delivery", async () => {
  const target = await resolvePublicEndpoint("https://[2606:4700:4700::1111]/hook");
  assert.equal(target.address.family, 6);
  assert.equal(target.address.address, "2606:4700:4700::1111");
});
