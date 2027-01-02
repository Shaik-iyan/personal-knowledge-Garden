const express = require("express");
const cors = require("cors");
require("dotenv").config();
const { getWebhookEncryptionKey } = require("./utils/webhookSecrets");

if (Buffer.byteLength(process.env.ACCESS_TOKEN_SECRET || "") < 32 ||
    process.env.ACCESS_TOKEN_SECRET.includes("replace-this")) {
  throw new Error("ACCESS_TOKEN_SECRET must be set to at least 32 bytes before starting the API");
}
getWebhookEncryptionKey();

const noteRoutes = require("./routes/noteRoutes");
const tagRoutes = require("./routes/tagRoutes");
const authRoutes = require("./routes/authRoutes");
const webhookRoutes = require("./routes/webhookRoutes");
const { encryptLegacyWebhookSecrets, startWebhookWorker } = require("./services/webhookEngine");
const app = express();

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "DENY");
  res.set("Referrer-Policy", "no-referrer");
  res.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  res.set("Permissions-Policy", "camera=(), geolocation=(), microphone=()");
  if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
  next();
});

const allowedOrigins = new Set((process.env.CORS_ORIGINS || "")
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean));
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Authorization", "Content-Type"],
}));
app.use(express.json({ limit: "100kb" }));

app.get("/", (req, res) => {
  res.status(200).json({
    message: "Personal Knowledge Garden API is running",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/notes", noteRoutes);
app.use("/api/tags", tagRoutes);
app.use("/api/webhooks", webhookRoutes);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  encryptLegacyWebhookSecrets()
    .then(() => startWebhookWorker())
    .catch(error => console.error("Webhook secret protection failed:", error.message));
});
