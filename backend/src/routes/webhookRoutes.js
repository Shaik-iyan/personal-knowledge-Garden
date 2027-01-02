const express = require("express");
const requireAuth = require("../middleware/requireAuth");
const { limitApi } = require("../middleware/apiLimits");
const { createWebhook, getWebhooks, deleteWebhook } = require("../controllers/webhookController");

const router = express.Router();
router.use(requireAuth, limitApi);
router.get("/", getWebhooks);
router.post("/", createWebhook);
router.delete("/:webhookId", deleteWebhook);

module.exports = router;
