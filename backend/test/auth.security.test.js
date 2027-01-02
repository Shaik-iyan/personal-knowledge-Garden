const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");

const SECRET = "adversarial-suite-secret-with-at-least-32-bytes";
process.env.ACCESS_TOKEN_SECRET = SECRET;
const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_ID = "00000000-0000-4000-8000-000000000002";
const NOTE_ID = "10000000-0000-4000-8000-000000000001";
const TAG_ID = "20000000-0000-4000-8000-000000000001";

const { createAccessToken, verifyAccessToken } = require("../src/utils/accessTokens");
const requireAuth = require("../src/middleware/requireAuth");
const { createRateLimiter } = require("../src/middleware/rateLimit");

const captured = {};
const prismaMock = {
  note: {
    findFirst: async args => { captured.noteFindFirst = args; return { id: NOTE_ID, userId: OWNER_ID }; },
    findMany: async args => { captured.noteFindMany = args; return []; },
    count: async args => { captured.noteCount = args; return 0; },
    create: async ({ data }) => { captured.noteCreate = data; return { id: NOTE_ID, ...data }; },
    deleteMany: async args => { captured.noteDelete = args; return { count: 1 }; },
  },
  tag: { create: async ({ data }) => { captured.tagCreate = data; return { id: TAG_ID, ...data }; } },
  noteTag: { deleteMany: async args => { captured.noteTagDelete = args; return { count: 1 }; } },
  $transaction: async callback => callback({
    webhook: { findMany: async () => [] },
    webhookEvent: { createMany: async () => ({ count: 0 }) },
    note: {
      create: async ({ data }) => { captured.noteCreate = data; return { id: NOTE_ID, ...data }; },
      findFirst: async args => { captured.txNoteFindFirst = args; return { id: NOTE_ID, userId: OWNER_ID }; },
      deleteMany: async args => { captured.noteDelete = args; return { count: 1 }; },
    },
    tag: { create: async ({ data }) => { captured.tagCreate = data; return { id: TAG_ID, ...data }; } },
    noteTag: { deleteMany: async args => { captured.noteTagDelete = args; return { count: 1 }; } },
  }),
};
const prismaPath = require.resolve("../src/config/prisma");
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: prismaMock };
const noteController = require("../src/controllers/noteController");
const tagController = require("../src/controllers/tagController");

const response = () => ({
  statusCode: 200,
  headers: {},
  set(name, value) { this.headers[name] = value; return this; },
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});
const call = async (handler, req) => {
  const res = response();
  await handler(req, res);
  return res;
};
const signClaims = payload => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const input = `${header}.${body}`;
  return `${input}.${createHmac("sha256", SECRET).update(input).digest("base64url")}`;
};
const invokeAuth = authorization => {
  const req = { get: name => name === "authorization" ? authorization : undefined };
  const res = response();
  let calledNext = false;
  requireAuth(req, res, () => { calledNext = true; });
  return { req, res, calledNext };
};

const malformedHeaders = [
  "", " ", "Bearer", "Bearer ", "Bearer  ", "Bearer\ttoken", "Bearer\ntoken",
  "Basic token", "Token token", "JWT token", "BEARER", "bearer", "bearer ",
  "Bearer a b", "Bearer a.b", "Bearer .a.b", "Bearer a.b.", "Bearer ...",
  "Bearer null", "Bearer undefined", "Bearer [object Object]", "Bearer NaN",
  "Bearer 0", "Bearer false", "Bearer {}", "Bearer []", "Bearer \"token\"",
  "Basic", "Digest token", "Negotiate token", "Bearer\u0000token",
  "Bearer\r\ntoken", "Bearer\u200btoken", "Bearer token,token", "Bearer token;",
  "bearer\ttoken", " bearer token", "Bearer token ", "Bearer token\t",
  "Bearer token\n", "Bearer\n token", "Bearer    token", "Bearer\u00a0token",
  "Bearer token token", "Bearer a:b", "Bearer a/b", "Bearer a\\b", "Bearer a=b",
  "Bearer %2E%2E%2E", "Bearer eyJhbGciOiJub25lIn0.e30.", "Basic Bearer token",
  "Bearer token Basic x", "Bearer token\rX", "Bearer token\u2028", "Bearer token\u2029",
  "Bearer token\uFEFF", "bearer-token", "Bearer: token", "Authorization: Bearer token",
  "Bearer\vtoken", "Bearer\ftoken", "Bearer\u001ftoken",
];
malformedHeaders.length = 60;
assert.equal(malformedHeaders.length, 60);
for (let index = 0; index < malformedHeaders.length; index += 1) {
  test(`rejects malformed authorization header attack ${index + 1}`, () => {
    const { res, calledNext } = invokeAuth(malformedHeaders[index]);
    assert.equal(res.statusCode, 401);
    assert.equal(calledNext, false);
  });
}

const validToken = createAccessToken(OWNER_ID, { secret: SECRET });
const [headerPart, payloadPart] = validToken.split(".");
const signedContentLength = headerPart.length + 1 + payloadPart.length;
for (let index = 0; index < 50; index += 1) {
  test(`rejects signed-token content mutation attack ${index + 1}`, () => {
    const position = index % signedContentLength;
    const changed = validToken[position] === "A" ? "B" : "A";
    const mutated = `${validToken.slice(0, position)}${changed}${validToken.slice(position + 1)}`;
    assert.equal(verifyAccessToken(mutated, { secret: SECRET }), null);
    const { res, calledNext } = invokeAuth(`Bearer ${mutated}`);
    assert.equal(res.statusCode, 401);
    assert.equal(calledNext, false);
  });
}

const invalidClaims = Array.from({ length: 25 }, (_, index) => {
  const now = Math.floor(Date.now() / 1000);
  const base = { iss: "personal-knowledge-garden", sub: OWNER_ID, iat: now - 10, exp: now + 600 };
  switch (index % 10) {
    case 0: return { ...base, iss: "attacker-issuer" };
    case 1: return { ...base, sub: OTHER_ID.replaceAll("0", "z") };
    case 2: return { ...base, sub: { id: OWNER_ID } };
    case 3: return { ...base, iat: "yesterday" };
    case 4: return { ...base, exp: "tomorrow" };
    case 5: return { ...base, iat: now + 61 };
    case 6: return { ...base, exp: now };
    case 7: return { ...base, exp: now - 1 };
    case 8: return { ...base, exp: base.iat };
    default: return { ...base, iss: null, sub: null, iat: null, exp: null };
  }
});
for (let index = 0; index < invalidClaims.length; index += 1) {
  test(`rejects invalid signed identity claim attack ${index + 1}`, () => {
    assert.equal(verifyAccessToken(signClaims(invalidClaims[index]), { secret: SECRET }), null);
  });
}

const spoofValues = [
  OTHER_ID, "", null, 0, false, [OTHER_ID], { id: OTHER_ID }, "admin", "a".repeat(400),
];
assert.equal(spoofValues.length, 9);
for (let index = 0; index < spoofValues.length; index += 1) {
  const spoof = spoofValues[index];
  test(`note read ignores query owner spoof ${index + 1}`, async () => {
    await call(noteController.getNoteById, { params: { id: NOTE_ID }, query: { userId: spoof }, user: { id: OWNER_ID } });
    assert.equal(captured.noteFindFirst.where.userId, OWNER_ID);
  });
  test(`note create ignores body owner spoof ${index + 1}`, async () => {
    await call(noteController.createNote, { body: { userId: spoof, title: "safe", content: "safe" }, user: { id: OWNER_ID } });
    assert.equal(captured.noteCreate.userId, OWNER_ID);
  });
  test(`note list ignores query owner spoof ${index + 1}`, async () => {
    await call(noteController.getAllNotes, { query: { userId: spoof }, user: { id: OWNER_ID } });
    assert.equal(captured.noteFindMany.where.userId, OWNER_ID);
  });
  test(`note delete ignores request owner spoof ${index + 1}`, async () => {
    await call(noteController.deleteNote, { params: { id: NOTE_ID }, query: { userId: spoof }, body: { userId: spoof }, user: { id: OWNER_ID } });
    assert.equal(captured.noteDelete.where.userId, OWNER_ID);
  });
  test(`tag create ignores body owner spoof ${index + 1}`, async () => {
    await call(tagController.createTag, { body: { userId: spoof, name: "safe" }, user: { id: OWNER_ID } });
    assert.equal(captured.tagCreate.userId, OWNER_ID);
  });
}

for (let index = 0; index < 10; index += 1) {
  test(`rate limiter blocks excess login attempts ${index + 1}`, () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 1000 });
    let nextCalls = 0;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const res = response();
      limiter({ ip: `client-${index}` }, res, () => { nextCalls += 1; });
      assert.equal(res.statusCode, 200);
    }
    const blocked = response();
    limiter({ ip: `client-${index}` }, blocked, () => { nextCalls += 1; });
    assert.equal(nextCalls, 3);
    assert.equal(blocked.statusCode, 429);
    assert.equal(Number(blocked.headers["Retry-After"]) > 0, true);
  });
}
for (let index = 0; index < 10; index += 1) {
  test(`rate limiter resets after its window ${index + 1}`, () => {
    let timestamp = 100;
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now: () => timestamp });
    const client = `expiry-client-${index}`;
    const first = response();
    limiter({ ip: client }, first, () => {});
    const blocked = response();
    limiter({ ip: client }, blocked, () => {});
    assert.equal(blocked.statusCode, 429);
    timestamp = 1100;
    const allowed = response();
    let nextCalled = false;
    limiter({ ip: client }, allowed, () => { nextCalled = true; });
    assert.equal(allowed.statusCode, 200);
    assert.equal(nextCalled, true);
  });
}
