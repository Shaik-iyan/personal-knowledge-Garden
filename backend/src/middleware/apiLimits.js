const { createRateLimiter } = require("./rateLimit");

// Per-process defaults. Use a shared store (such as Redis) when running multiple
// API instances so every instance enforces the same client budget.
const limitApi = createRateLimiter({ limit: 120, windowMs: 60 * 1000 });
const limitTraversal = createRateLimiter({ limit: 12, windowMs: 60 * 1000 });

module.exports = { limitApi, limitTraversal };
