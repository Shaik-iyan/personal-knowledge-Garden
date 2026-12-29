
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

module.exports = {
  getAllNotes,
  createNote,
  getNoteById,
};
