const respondWithError = (res, error, {
  operation,
  message,
  mappings = {},
  status = 500,
} = {}) => {
  const mapped = error?.code && Object.hasOwn(mappings, error.code) ? mappings[error.code] : undefined;
  if (mapped) {
    return res.status(mapped.status).json({ success: false, message: mapped.message });
  }

  console.error(`${operation || "Request"} error:`, error);
  return res.status(status).json({ success: false, message });
};

module.exports = { respondWithError };
