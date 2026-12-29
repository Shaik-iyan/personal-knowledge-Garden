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

module.exports = { getAllNotes };