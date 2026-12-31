const createRateLimiter = ({ limit, windowMs, now = Date.now, maxEntries = 10000 }) => {
  if (!Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
    throw new TypeError("Rate limiter requires a positive limit and windowMs");
  }

  const buckets = new Map();
  let requestsSinceCleanup = 0;

  return (req, res, next) => {
    const timestamp = now();
    const key = req.ip || req.socket?.remoteAddress || "unknown";
    let bucket = buckets.get(key);

    if (!bucket || timestamp - bucket.startedAt >= windowMs) {
      bucket = { startedAt: timestamp, count: 0 };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.startedAt + windowMs - timestamp) / 1000));
      res.set("Retry-After", String(retryAfter));
      return res.status(429).json({ success: false, message: "Too many requests; try again later" });
    }

    requestsSinceCleanup += 1;
    if (requestsSinceCleanup >= 100) {
      requestsSinceCleanup = 0;
      for (const [client, entry] of buckets) {
        if (timestamp - entry.startedAt >= windowMs) buckets.delete(client);
      }
      if (buckets.size > maxEntries) {
        const excess = buckets.size - maxEntries;
        for (const client of buckets.keys()) {
          buckets.delete(client);
          if (buckets.size <= maxEntries - excess) break;
        }
      }
    }

    if (buckets.size > maxEntries) {
      buckets.delete(key);
      res.set("Retry-After", String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ success: false, message: "Too many requests; try again later" });
    }

    return next();
  };
};

module.exports = { createRateLimiter };
