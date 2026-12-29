
const prisma = require("../config/prisma");

const getAllNotes = async (req, res) => {
  try {
    const notes = await prisma.note.findMany();

    return res.status(200).json({
      success: true,
      data: notes,
    });
  } catch (error) {
    console.error("Get notes error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch notes",
    });
  }
};

const createNote = async (req, res) => {
  try {
    const { userId, title, content } = req.body;

    if (!userId || !title || !content) {
      return res.status(400).json({
        success: false,
        message: "userId, title and content are required",
      });
    }

    const note = await prisma.note.create({
      data: { userId, title, content },
    });

    return res.status(201).json({
      success: true,
      data: note,
    });
  } catch (error) {
    console.error("Create note error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create note",
    });
  }
};

const getNoteById = async (req, res) => {
  try {
    const { id } = req.params;

    const note = await prisma.note.findUnique({
      where: { id },
    });

    if (!note) {
      return res.status(404).json({
        success: false,
        message: "Note not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: note,
    });
  } catch (error) {
    console.error("Get note error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch note",
    });
  }
};

const updateNote = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content } = req.body;

    // At least one field must be provided
    if (title === undefined && content === undefined) {
      return res.status(400).json({
        success: false,
        message: "Provide title or content to update",
      });
    }

    // Validate provided fields
    if (
      (title !== undefined &&
        (typeof title !== "string" || !title.trim())) ||
      (content !== undefined &&
        (typeof content !== "string" || !content.trim()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Title and content must be non-empty strings",
      });
    }

    const data = {};

    if (title !== undefined) data.title = title.trim();
    if (content !== undefined) data.content = content.trim();

    const updatedNote = await prisma.note.update({
      where: { id },
      data,
    });

    return res.status(200).json({
      success: true,
      message: "Note updated successfully",
      data: updatedNote,
    });
  } catch (error) {
    console.error("Update note error:", error);

    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Note not found",
      });
    }

    if (error.code === "P2023") {
      return res.status(400).json({
        success: false,
        message: "Invalid note ID",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to update note",
    });
  }
};


const deleteNote = async (req, res) => {
  try {
    const { id } = req.params;

    await prisma.note.delete({
      where: { id },
    });

    return res.status(200).json({
      success: true,
      message: "Note deleted successfully",
    });
  } catch (error) {
    console.error("Delete note error:", error);

    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Note not found",
      });
    }

    if (error.code === "P2023") {
      return res.status(400).json({
        success: false,
        message: "Invalid note ID",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to delete note",
    });
  }
};


module.exports = {
  getAllNotes,
  createNote,
  getNoteById,
   updateNote,
   deleteNote
};
