const express = require("express");
const cors = require("cors");
require("dotenv").config();

if (Buffer.byteLength(process.env.ACCESS_TOKEN_SECRET || "") < 32 ||
    process.env.ACCESS_TOKEN_SECRET.includes("replace-this")) {
  throw new Error("ACCESS_TOKEN_SECRET must be set to at least 32 bytes before starting the API");
}

const noteRoutes = require("./routes/noteRoutes");
const tagRoutes = require("./routes/tagRoutes");
const authRoutes = require("./routes/authRoutes");
const webhookRoutes = require("./routes/webhookRoutes");
const { startWebhookWorker } = require("./services/webhookEngine");
const app = express();

app.use(cors());
app.use(express.json());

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
  startWebhookWorker();
});
