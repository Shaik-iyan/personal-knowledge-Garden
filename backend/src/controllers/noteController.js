const prisma = require("../config/prisma");

const getAllNotes = async (req, res) => {
  try {
    const notes = await prisma.note.findMany();

    res.status(200).json({
      success: true,
      data: notes,
    });
  } catch (error) {
    res.status(500).json({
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

module.exports = { getAllNotes, createNote };
