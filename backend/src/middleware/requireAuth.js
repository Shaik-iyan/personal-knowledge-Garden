const { verifyAccessToken } = require("../utils/accessTokens");

const requireAuth = (req, res, next) => {
  const authorization = req.get("authorization");
  if (typeof authorization !== "string") {
    return res.status(401).json({ success: false, message: "Bearer token is required" });
  }

  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  const identity = match && verifyAccessToken(match[1]);
  if (!identity) {
    return res.status(401).json({ success: false, message: "Invalid or expired access token" });
  }

  req.user = { id: identity.userId };
  return next();
};

module.exports = requireAuth;
