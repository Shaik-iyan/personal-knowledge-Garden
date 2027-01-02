const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");

process.env.ACCESS_TOKEN_SECRET = "test-only-secret-that-is-at-least-32-bytes-long";

const { hashPassword, verifyPassword } = require("../src/utils/passwords");
const { createAccessToken, verifyAccessToken } = require("../src/utils/accessTokens");
const requireAuth = require("../src/middleware/requireAuth");
const SECRET = process.env.ACCESS_TOKEN_SECRET;
const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_ID = "00000000-0000-4000-8000-000000000002";
const NOTE_ID = "10000000-0000-4000-8000-000000000001";
const TAG_ID = "20000000-0000-4000-8000-000000000001";

const storedHashPromise = hashPassword("correct-horse-battery-staple");
let userRecord;
let createUserError = null;
let captured = {};
const prismaMock = {
  user: {
    create: async ({ data }) => {
      if (createUserError) throw createUserError;
      userRecord = { id: OWNER_ID, name: data.name, email: data.email, passwordHash: data.passwordHash };
      return userRecord;
    },
    findUnique: async ({ where }) => where.email === userRecord?.email ? userRecord : null,
  },
  note: {
    findMany: async (args) => { captured.noteFindMany = args; return []; },
    count: async (args) => { captured.noteCount = args; return 0; },
    findFirst: async (args) => { captured.noteFindFirst = args; return { id: NOTE_ID, userId: OWNER_ID, content: "before" }; },
    create: async ({ data }) => { captured.noteCreate = data; return { id: NOTE_ID, ...data }; },
    deleteMany: async (args) => { captured.noteDelete = args; return { count: 1 }; },
  },
  noteLink: {},
  revision: {},
  tag: {
    create: async ({ data }) => { captured.tagCreate = data; return { id: TAG_ID, ...data }; },
  },
  noteTag: {
    deleteMany: async (args) => { captured.noteTagDelete = args; return { count: 1 }; },
  },
  $transaction: async (callback) => callback({
    webhook: { findMany: async () => [] },
    webhookEvent: { createMany: async () => ({ count: 0 }) },
    note: {
      create: async ({ data }) => { captured.noteCreate = data; return { id: NOTE_ID, ...data }; },
      deleteMany: async (args) => { captured.noteDelete = args; return { count: 1 }; },
      findFirst: async (args) => { captured.txNoteFindFirst = args; return { id: NOTE_ID, userId: OWNER_ID, content: "before" }; },
      update: async ({ data }) => ({ id: NOTE_ID, ...data }),
    },
    revision: { create: async (args) => { captured.revisionCreate = args; return args.data; } },
    tag: { create: async ({ data }) => { captured.tagCreate = data; return { id: TAG_ID, ...data }; } },
    noteTag: {
      create: async ({ data }) => data,
      findFirst: async () => ({ noteId: NOTE_ID, tagId: TAG_ID, userId: OWNER_ID }),
      deleteMany: async (args) => { captured.noteTagDelete = args; return { count: 1 }; },
    },
  }),
};

const prismaPath = require.resolve("../src/config/prisma");
require.cache[prismaPath] = {
  id: prismaPath,
  filename: prismaPath,
  loaded: true,
  exports: prismaMock,
};

const { register, login } = require("../src/controllers/authController");
const noteController = require("../src/controllers/noteController");
const tagController = require("../src/controllers/tagController");

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const call = async (handler, request) => {
  const res = response();
  await handler(request, res);
  return res;
};

const signedPayload = (payload) => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const input = `${header}.${body}`;
  const signature = createHmac("sha256", SECRET).update(input).digest("base64url");
  return `${input}.${signature}`;
};

test("scrypt password hash verifies the original password", async () => {
  const hash = await storedHashPromise;
  assert.match(hash, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword("correct-horse-battery-staple", hash), true);
});

for (let index = 0; index < 100; index += 1) {
  test(`scrypt rejects altered password candidate ${index + 1}`, async () => {
    const hash = await storedHashPromise;
    assert.equal(await verifyPassword(`incorrect-password-candidate-${index + 1}`, hash), false);
  });
}

test("access token accepts a valid signed identity", () => {
  const token = createAccessToken(OWNER_ID, { secret: SECRET, now: 1000 });
  assert.deepEqual(verifyAccessToken(token, { secret: SECRET, now: 1001 }), {
    userId: OWNER_ID,
    expiresAt: 1900,
  });
});
test("access token rejects signature tampering", () => {
  const token = createAccessToken(OWNER_ID, { secret: SECRET, now: 1000 });
  const last = token.at(-1) === "a" ? "b" : "a";
  assert.equal(verifyAccessToken(`${token.slice(0, -1)}${last}`, { secret: SECRET, now: 1001 }), null);
});
test("access token rejects expired claims", () => {
  const token = createAccessToken(OWNER_ID, { secret: SECRET, now: 1000 });
  assert.equal(verifyAccessToken(token, { secret: SECRET, now: 1900 }), null);
});
test("access token rejects a different signing secret", () => {
  const token = createAccessToken(OWNER_ID, { secret: SECRET, now: 1000 });
  assert.equal(verifyAccessToken(token, { secret: `${SECRET}-wrong`, now: 1001 }), null);
});
test("access token rejects malformed token structure", () => {
  assert.equal(verifyAccessToken("one.two", { secret: SECRET }), null);
});
test("access token rejects the wrong issuer", () => {
  assert.equal(verifyAccessToken(signedPayload({ iss: "other", sub: OWNER_ID, iat: 10, exp: 9999 }), { secret: SECRET, now: 100 }), null);
});
test("access token rejects an invalid subject", () => {
  assert.equal(verifyAccessToken(signedPayload({ iss: "personal-knowledge-garden", sub: "not-a-uuid", iat: 10, exp: 9999 }), { secret: SECRET, now: 100 }), null);
});
test("access token rejects an implausibly future issue time", () => {
  assert.equal(verifyAccessToken(signedPayload({ iss: "personal-knowledge-garden", sub: OWNER_ID, iat: 200, exp: 9999 }), { secret: SECRET, now: 100 }), null);
});

const authMiddlewareCall = (authorization) => {
  const req = { get: name => name === "authorization" ? authorization : undefined };
  const res = response();
  let nextCalled = false;
  const next = () => { nextCalled = true; };
  requireAuth(req, res, next);
  return { req, res, nextCalled };
};

test("middleware rejects a missing authorization header", () => {
  const { res, nextCalled } = authMiddlewareCall(undefined);
  assert.equal(res.statusCode, 401); assert.equal(nextCalled, false);
});
test("middleware rejects Basic authentication", () => {
  const { res, nextCalled } = authMiddlewareCall("Basic dXNlcjpwYXNz");
  assert.equal(res.statusCode, 401); assert.equal(nextCalled, false);
});
test("middleware rejects an empty Bearer value", () => {
  const { res, nextCalled } = authMiddlewareCall("Bearer ");
  assert.equal(res.statusCode, 401); assert.equal(nextCalled, false);
});
test("middleware rejects extra authorization fields", () => {
  const { res, nextCalled } = authMiddlewareCall("Bearer token extra");
  assert.equal(res.statusCode, 401); assert.equal(nextCalled, false);
});
test("middleware rejects a bad token", () => {
  const { res, nextCalled } = authMiddlewareCall("Bearer bad.token.signature");
  assert.equal(res.statusCode, 401); assert.equal(nextCalled, false);
});
test("middleware rejects an expired token", () => {
  const expired = createAccessToken(OWNER_ID, { secret: SECRET, now: 1 });
  const { res, nextCalled } = authMiddlewareCall(`Bearer ${expired}`);
  assert.equal(res.statusCode, 401); assert.equal(nextCalled, false);
});
test("middleware installs the verified user identity", () => {
  const token = createAccessToken(OWNER_ID, { secret: SECRET });
  const { req, nextCalled } = authMiddlewareCall(`Bearer ${token}`);
  assert.deepEqual(req.user, { id: OWNER_ID }); assert.equal(nextCalled, true);
});
test("middleware accepts case-insensitive Bearer scheme", () => {
  const token = createAccessToken(OWNER_ID, { secret: SECRET });
  const { req, nextCalled } = authMiddlewareCall(`bearer ${token}`);
  assert.deepEqual(req.user, { id: OWNER_ID }); assert.equal(nextCalled, true);
});

const invalidRegistrations = [
  undefined,
  null,
  {},
  { name: 9, email: "a@example.com", password: "correct-horse-battery" },
  { name: " ", email: "a@example.com", password: "correct-horse-battery" },
  { name: "x".repeat(81), email: "a@example.com", password: "correct-horse-battery" },
  { name: "A", email: "not-an-email", password: "correct-horse-battery" },
  { name: "A", email: `${"a".repeat(250)}@example.com`, password: "correct-horse-battery" },
  { name: "A", email: "a@example.com", password: "short" },
  { name: "A", email: "a@example.com", password: "x".repeat(129) },
];
for (let index = 0; index < invalidRegistrations.length; index += 1) {
  test(`registration rejects invalid input case ${index + 1}`, async () => {
    const res = await call(register, { body: invalidRegistrations[index] });
    assert.equal(res.statusCode, 400);
  });
}

test("registration hashes password and omits hash from response", async () => {
  createUserError = null;
  const res = await call(register, { body: { name: "Garden User", email: "Garden@Example.com", password: "correct-horse-battery-staple" } });
  assert.equal(res.statusCode, 201);
  assert.equal(userRecord.email, "garden@example.com");
  assert.notEqual(userRecord.passwordHash, "correct-horse-battery-staple");
  assert.equal(res.body.data.user.passwordHash, undefined);
  assert.ok(verifyAccessToken(res.body.data.accessToken));
});
test("registration returns conflict for a duplicate email", async () => {
  createUserError = { code: "P2002" };
  const res = await call(register, { body: { name: "Garden User", email: "garden@example.com", password: "correct-horse-battery-staple" } });
  createUserError = null;
  assert.equal(res.statusCode, 409);
});
test("login returns a token for valid credentials", async () => {
  const res = await call(login, { body: { email: "GARDEN@example.com", password: "correct-horse-battery-staple" } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.user.id, OWNER_ID);
  assert.ok(verifyAccessToken(res.body.data.accessToken));
});
test("login rejects a wrong password", async () => {
  const res = await call(login, { body: { email: "garden@example.com", password: "wrong-password-value" } });
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, "Invalid email or password");
});
test("login rejects an unknown email without revealing which field failed", async () => {
  const res = await call(login, { body: { email: "unknown@example.com", password: "wrong-password-value" } });
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, "Invalid email or password");
});
test("login rejects missing credentials before database access", async () => {
  const res = await call(login, { body: { email: "garden@example.com" } });
  assert.equal(res.statusCode, 400);
});

test("note read scopes its lookup to the token user, ignoring spoofed query userId", async () => {
  captured = {};
  await call(noteController.getNoteById, { params: { id: NOTE_ID }, query: { userId: OTHER_ID }, user: { id: OWNER_ID } });
  assert.deepEqual(captured.noteFindFirst.where, { id: NOTE_ID, userId: OWNER_ID });
});
test("note create takes owner from token, ignoring body userId", async () => {
  captured = {};
  await call(noteController.createNote, { body: { userId: OTHER_ID, title: "Title", content: "Content" }, user: { id: OWNER_ID } });
  assert.equal(captured.noteCreate.userId, OWNER_ID);
});
test("note list scopes database query to token user", async () => {
  captured = {};
  await call(noteController.getAllNotes, { query: { userId: OTHER_ID }, user: { id: OWNER_ID } });
  assert.equal(captured.noteFindMany.where.userId, OWNER_ID);
});
test("note update checks ownership inside its transaction", async () => {
  captured = {};
  await call(noteController.updateNote, { params: { id: NOTE_ID }, body: { title: "Changed" }, user: { id: OWNER_ID } });
  assert.deepEqual(captured.txNoteFindFirst.where, { id: NOTE_ID, userId: OWNER_ID });
});
test("note delete scopes mutation to token user", async () => {
  captured = {};
  await call(noteController.deleteNote, { params: { id: NOTE_ID }, user: { id: OWNER_ID } });
  assert.deepEqual(captured.noteDelete.where, { id: NOTE_ID, userId: OWNER_ID });
});
test("tag create takes owner from token, ignoring body userId", async () => {
  captured = {};
  await call(tagController.createTag, { body: { userId: OTHER_ID, name: "garden" }, user: { id: OWNER_ID } });
  assert.equal(captured.tagCreate.userId, OWNER_ID);
});
test("tag removal scopes mutation to token user", async () => {
  captured = {};
  await call(tagController.removeTagFromNote, { params: { noteId: NOTE_ID, tagId: TAG_ID }, user: { id: OWNER_ID } });
  assert.deepEqual(captured.noteTagDelete.where, { noteId: NOTE_ID, tagId: TAG_ID, userId: OWNER_ID });
});
