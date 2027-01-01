
const express = require("express");
const router = express.Router();
const requireAuth = require("../middleware/requireAuth");
const { limitApi } = require("../middleware/apiLimits");

const { createTag, renameTag,
    getAllTags } = require("../controllers/tagController");

router.use(requireAuth, limitApi);
router.get("/", getAllTags);
router.post("/", createTag);
router.patch("/:tagId", renameTag);
module.exports = router;
