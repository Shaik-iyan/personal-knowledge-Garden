const { promisify } = require("node:util");
const { scrypt: scryptCallback, randomBytes, timingSafeEqual } = require("node:crypto");

const scrypt = promisify(scryptCallback);
const COST = 16384;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;
const DUMMY_SALT = Buffer.from("personal-knowledge-garden-login-check");

const deriveKey = (password, salt) => scrypt(password, salt, KEY_LENGTH, {
  N: COST,
  r: BLOCK_SIZE,
  p: PARALLELIZATION,
  maxmem: MAX_MEMORY,
});

const hashPassword = async (password) => {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return `scrypt$${COST}$${BLOCK_SIZE}$${PARALLELIZATION}$${salt.toString("base64url")}$${key.toString("base64url")}`;
};

const verifyPassword = async (password, encodedHash) => {
  const parts = typeof encodedHash === "string" ? encodedHash.split("$") : [];
  const validFormat = parts.length === 6 &&
    parts[0] === "scrypt" &&
    Number(parts[1]) === COST &&
    Number(parts[2]) === BLOCK_SIZE &&
    Number(parts[3]) === PARALLELIZATION &&
    parts[4]?.length === 22 &&
    parts[5]?.length === 86;

  const salt = validFormat ? Buffer.from(parts[4], "base64url") : DUMMY_SALT;
  const expected = validFormat ? Buffer.from(parts[5], "base64url") : Buffer.alloc(KEY_LENGTH);
  const actual = await deriveKey(password, salt);

  return validFormat && expected.length === KEY_LENGTH && timingSafeEqual(actual, expected);
};

module.exports = { hashPassword, verifyPassword };
