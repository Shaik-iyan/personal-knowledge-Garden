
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

module.exports = { createTag };
