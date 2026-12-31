const prisma = require("../config/prisma");
const validateUUID = require("../utils/validateUUID");
const { hashPassword, verifyPassword } = require("../utils/passwords");
const { createAccessToken, TOKEN_LIFETIME_SECONDS } = require("../utils/accessTokens");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publicUser = ({ id, name, email }) => ({ id, name, email });

const register = async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body.password;

  if (!name || name.length > 80 || !EMAIL_PATTERN.test(email) || email.length > 254 ||
      typeof password !== "string" || password.length < 12 || password.length > 128) {
    return res.status(400).json({
      success: false,
      message: "Provide a name (1-80 characters), valid email, and password (12-128 characters)",
    });
  }

  try {
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({ data: { name, email, passwordHash } });
    const accessToken = createAccessToken(user.id);
    return res.status(201).json({
      success: true,
      data: { user: publicUser(user), accessToken, tokenType: "Bearer", expiresIn: TOKEN_LIFETIME_SECONDS },
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({ success: false, message: "An account with this email already exists" });
    }
    console.error("Register error:", error);
    return res.status(500).json({ success: false, message: "Unable to create account" });
  }
};

const login = async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body.password;
  if (!EMAIL_PATTERN.test(email) || email.length > 254 ||
      typeof password !== "string" || password.length < 1 || password.length > 128) {
    return res.status(400).json({ success: false, message: "Email and password are required" });
  }

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    const passwordMatches = await verifyPassword(password, user?.passwordHash);
    if (!user || !passwordMatches || !validateUUID(user.id)) {
      return res.status(401).json({ success: false, message: "Invalid email or password" });
    }

    const accessToken = createAccessToken(user.id);
    return res.status(200).json({
      success: true,
      data: { user: publicUser(user), accessToken, tokenType: "Bearer", expiresIn: TOKEN_LIFETIME_SECONDS },
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ success: false, message: "Unable to log in" });
  }
};

module.exports = { register, login };
