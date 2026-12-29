
const express = require("express");
const router = express.Router();

const { createTag, getAllTags } = require("../controllers/tagController");

router.get("/", getAllTags);
router.post("/", createTag);

module.exports = router;
