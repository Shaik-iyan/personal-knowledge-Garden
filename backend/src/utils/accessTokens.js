const { createHmac, timingSafeEqual } = require("node:crypto");
const validateUUID = require("./validateUUID");

const ISSUER = "personal-knowledge-garden";
const TOKEN_LIFETIME_SECONDS = 15 * 60;
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

const getSecret = (secret = process.env.ACCESS_TOKEN_SECRET) => {
  if (typeof secret !== "string" || Buffer.byteLength(secret) < 32) {
    throw new Error("ACCESS_TOKEN_SECRET must contain at least 32 bytes");
  }
  return secret;
};

const sign = (input, secret) => createHmac("sha256", getSecret(secret)).update(input).digest();

const createAccessToken = (userId, options = {}) => {
  if (!validateUUID(userId)) throw new TypeError("A valid user ID is required");
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({ iss: ISSUER, sub: userId, iat: now, exp: now + TOKEN_LIFETIME_SECONDS });
  const input = `${header}.${payload}`;
  const signature = sign(input, options.secret).toString("base64url");
  return `${input}.${signature}`;
};

const verifyAccessToken = (token, options = {}) => {
  if (typeof token !== "string" || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some(part => !part)) return null;

  try {
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;

    const expected = sign(`${encodedHeader}.${encodedPayload}`, options.secret);
    const actual = Buffer.from(encodedSignature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

    const now = options.now ?? Math.floor(Date.now() / 1000);
    if (payload.iss !== ISSUER || !validateUUID(payload.sub) ||
        !Number.isInteger(payload.iat) || !Number.isInteger(payload.exp) ||
        payload.iat > now + 60 || payload.exp <= now || payload.exp <= payload.iat) {
      return null;
    }

    return { userId: payload.sub, expiresAt: payload.exp };
  } catch {
    return null;
  }
};

module.exports = { createAccessToken, verifyAccessToken, TOKEN_LIFETIME_SECONDS };
