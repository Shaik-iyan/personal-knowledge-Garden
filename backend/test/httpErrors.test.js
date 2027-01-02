const test = require("node:test");
const assert = require("node:assert/strict");
const { respondWithError } = require("../src/utils/httpErrors");

const createResponse = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test("reusable error handler maps known Prisma errors", () => {
  const res = createResponse();
  respondWithError(res, { code: "P2002" }, {
    operation: "Create tag",
    message: "Failed to create tag",
    mappings: { P2002: { status: 409, message: "Tag already exists" } },
  });
  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, { success: false, message: "Tag already exists" });
});

test("reusable error handler logs and returns a safe fallback message", () => {
  const res = createResponse();
  const originalError = console.error;
  const logged = [];
  const unexpectedError = new Error("database detail");
  unexpectedError.code = "toString";
  console.error = (...args) => logged.push(args);
  try {
    respondWithError(res, unexpectedError, {
      operation: "Read notes",
      message: "Failed to fetch notes",
    });
  } finally {
    console.error = originalError;
  }
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { success: false, message: "Failed to fetch notes" });
  assert.equal(logged.length, 1);
  assert.equal(logged[0][0], "Read notes error:");
});
