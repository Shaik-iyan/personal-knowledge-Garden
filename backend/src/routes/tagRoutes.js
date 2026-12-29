
const express = require("express");
const router = express.Router();

const { createTag, renameTag,
    getAllTags } = require("../controllers/tagController");

router.get("/", getAllTags);
router.post("/", createTag);
router.patch("/:tagId", renameTag);
module.exports = router;
