const { randomBytes } = require("node:crypto");
const prisma = require("../config/prisma");
const validateUUID = require("../utils/validateUUID");
const { WEBHOOK_EVENT_TYPES } = require("../utils/webhookTypes");
const { respondWithError } = require("../utils/httpErrors");
const { encryptWebhookSecret } = require("../utils/webhookSecrets");

const publicWebhook = ({ id, endpoint, eventTypes, createdAt }) => ({ id, endpoint, eventTypes, createdAt });

const createWebhook = async (req, res) => {
  const userId = req.user.id;
  const { endpoint, eventTypes = ["*"] } = req.body || {};
  let parsed;
  try { parsed = new URL(endpoint); } catch {}
  if (typeof endpoint !== "string" || !parsed || parsed.protocol !== "https:" ||
      parsed.username || parsed.password || !Array.isArray(eventTypes) || eventTypes.length === 0 ||
      eventTypes.some(type => type !== "*" && !WEBHOOK_EVENT_TYPES.includes(type)) ||
      (eventTypes.includes("*") && eventTypes.length > 1)) {
    return res.status(400).json({ success: false, message: "Provide an HTTPS endpoint and valid eventTypes" });
  }

  try {
    const secret = randomBytes(32).toString("base64url");
    const webhook = await prisma.webhook.create({
      data: { userId, endpoint: parsed.toString(), secret: encryptWebhookSecret(secret), eventTypes },
    });
    return res.status(201).json({ success: true, data: { ...publicWebhook(webhook), secret } });
  } catch (error) {
    return respondWithError(res, error, { operation: "Create webhook", message: "Failed to create webhook" });
  }
};

const getWebhooks = async (req, res) => {
  try {
    const webhooks = await prisma.webhook.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, endpoint: true, eventTypes: true, createdAt: true },
    });
    return res.status(200).json({ success: true, data: webhooks });
  } catch (error) {
    return respondWithError(res, error, { operation: "Get webhooks", message: "Failed to fetch webhooks" });
  }
};

const deleteWebhook = async (req, res) => {
  if (!validateUUID(req.params.webhookId)) {
    return res.status(400).json({ success: false, message: "Invalid webhook ID" });
  }
  try {
    const result = await prisma.webhook.deleteMany({ where: { id: req.params.webhookId, userId: req.user.id } });
    if (result.count === 0) return res.status(404).json({ success: false, message: "Webhook not found" });
    return res.status(200).json({ success: true, message: "Webhook deleted" });
  } catch (error) {
    return respondWithError(res, error, { operation: "Delete webhook", message: "Failed to delete webhook" });
  }
};

module.exports = { createWebhook, getWebhooks, deleteWebhook };
