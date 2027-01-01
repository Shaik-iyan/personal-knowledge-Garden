
const express = require("express");
const router = express.Router();
const requireAuth = require("../middleware/requireAuth");
const { limitApi, limitTraversal } = require("../middleware/apiLimits");

const {
  getAllNotes,
  createNote,
  getNoteById,
   updateNote,
   deleteNote,
    createNoteLink,getOutgoingLinks,
    getBacklinks,deleteNoteLink,getNoteRevisions,
    getBFS,getDFS
} = require("../controllers/noteController");
const { assignTagToNote,removeTagFromNote } = require("../controllers/tagController");

router.use(requireAuth, limitApi);

router.post("/:noteId/tags", assignTagToNote);
router.delete("/:noteId/tags/:tagId", removeTagFromNote);
router.post("/:noteId/links", createNoteLink);
router.get("/:noteId/links", getOutgoingLinks);
router.get("/:noteId/backlinks", getBacklinks);
router.delete("/:noteId/links/:targetNoteId", deleteNoteLink);
router.get("/:noteId/revisions", getNoteRevisions);
router.get("/:noteId/traverse/bfs", limitTraversal, getBFS);
router.get("/:noteId/traverse/dfs", limitTraversal, getDFS);

router.get("/", getAllNotes);
router.post("/", createNote);
router.get("/:id", getNoteById);
router.put("/:id", updateNote);
router.delete("/:id",deleteNote);


module.exports = router;
