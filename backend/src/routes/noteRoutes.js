const express = require("express");

const router = express.Router();

const { getAllNotes } = require("../controllers/noteController");


router.get("/", getAllNotes);

router.post("/", (req, res) => {
  res.json({ message: "Create note" });
});

module.exports = router;