
const express = require("express");
const router = express.Router();

const {
  getAllNotes,
  createNote,
  getNoteById,
   updateNote,
} = require("../controllers/noteController");

router.get("/", getAllNotes);
router.post("/", createNote);
router.get("/:id", getNoteById);
router.put("/:id", updateNote);

module.exports = router;
