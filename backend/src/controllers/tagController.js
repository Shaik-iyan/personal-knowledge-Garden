
const prisma = require("../config/prisma");

const createTag = async (req, res) => {
  try {
    const { userId, name } = req.body;

    if (
      typeof userId !== "string" ||
      typeof name !== "string" ||
      !userId.trim() ||
      !name.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid userId and tag name are required",
      });
    }

    const tag = await prisma.tag.create({
      data: {
        userId: userId.trim(),
        name: name.trim(),
      },
    });

    return res.status(201).json({
      success: true,
      data: tag,
    });

  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "Tag already exists",
      });
    }

    console.error("Create tag error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create tag",
    });
  }
};

const getAllTags = async (req, res) => {
  try {
    const { userId } = req.query;

    if (typeof userId !== "string" || !userId.trim()) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }

    const tags = await prisma.tag.findMany({
      where: {
        userId: userId.trim(),
      },
      orderBy: {
        name: "asc",
      },
    });

    return res.status(200).json({
      success: true,
      count: tags.length,
      data: tags,
    });
  } catch (error) {
    console.error("Get tags error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch tags",
    });
  }
};
const assignTagToNote = async (req, res) => {
  try {
    const { noteId } = req.params;
    const { tagId, userId } = req.body;

    if (!noteId || !tagId || !userId) {
      return res.status(400).json({
        success: false,
        message: "noteId, tagId and userId are required",
      });
    }

    const assignment = await prisma.noteTag.create({
      data: {
        noteId,
        tagId,
        userId,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Tag assigned to note",
      data: assignment,
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "Tag already assigned to this note",
      });
    }

    if (error.code === "P2003") {
      return res.status(400).json({
        success: false,
        message: "Invalid note, tag or user relationship",
      });
    }

    console.error("Assign tag error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to assign tag",
    });
  }
};

const removeTagFromNote = async (req, res) => {
  try {
    const { noteId, tagId } = req.params;

    if (!noteId || !tagId) {
      return res.status(400).json({
        success: false,
        message: "noteId and tagId are required",
      });
    }

    await prisma.noteTag.delete({
      where: {
        noteId_tagId: {
          noteId,
          tagId,
        },
      },
    });

    return res.status(200).json({
      success: true,
      message: "Tag removed from note successfully",
    });

  } catch (error) {
    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Tag assignment not found",
      });
    }

    console.error("Remove tag error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to remove tag",
    });
  }
};

const renameTag = async (req, res) => {
  try {
    const { tagId } = req.params;
    const { userId, name } = req.body;

    if (
      !tagId ||
      typeof userId !== "string" ||
      typeof name !== "string" ||
      !userId.trim() ||
      !name.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid tagId, userId and name are required",
      });
    }

    const updated = await prisma.tag.updateMany({
      where: {
        id: tagId,
        userId: userId.trim(),
      },
      data: {
        name: name.trim(),
      },
    });

    if (updated.count === 0) {
      return res.status(404).json({
        success: false,
        message: "Tag not found",
      });
    }

    const tag = await prisma.tag.findFirst({
      where: {
        id: tagId,
        userId: userId.trim(),
      },
    });

    return res.status(200).json({
      success: true,
      message: "Tag renamed successfully",
      data: tag,
    });

  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "A tag with this name already exists",
      });
    }

    console.error("Rename tag error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to rename tag",
    });
  }
};
module.exports = { createTag,getAllTags,assignTagToNote,
    removeTagFromNote,renameTag};
