const express = require("express");
const { register, login } = require("../controllers/authController");
const { createRateLimiter } = require("../middleware/rateLimit");

const router = express.Router();
const limitRegistration = createRateLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });
const limitLogin = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });

router.post("/register", limitRegistration, register);
router.post("/login", limitLogin, login);

module.exports = router;
