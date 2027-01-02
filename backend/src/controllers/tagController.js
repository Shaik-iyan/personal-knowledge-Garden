
const prisma = require("../config/prisma");
const validateUUID = require("../utils/validateUUID");
const { emitWebhookEvent } = require("../utils/webhookEvents");

const createTag = async (req, res) => {
  try {
    const { name } = req.body || {};
    const userId = req.user.id;

    if (
      typeof name !== "string" ||
      !name.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid tag name is required",
      });
    }

    const tag = await prisma.$transaction(async (tx) => {
      const created = await tx.tag.create({
        data: { userId: userId.trim(), name: name.trim() },
      });
      await emitWebhookEvent(tx, userId, "tag.created", { tag: created });
      return created;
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
    const userId = req.user.id;

    const tags = await prisma.tag.findMany({
      where: { userId },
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
    const { tagId } = req.body || {};
    const userId = req.user.id;

    if (!tagId) {
      return res.status(400).json({
        success: false,
        message: "tagId is required",
      });
    }
    if (!validateUUID(noteId) || !validateUUID(tagId)) {
      return res.status(400).json({ success: false, message: "Invalid note or tag ID" });
    }

    const assignment = await prisma.$transaction(async (tx) => {
      const created = await tx.noteTag.create({ data: { noteId, tagId, userId } });
      await emitWebhookEvent(tx, userId, "tag.assigned", { assignment: created });
      return created;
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
      return res.status(404).json({
        success: false,
        message: "Note or tag not found",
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
    const userId = req.user.id;

    if (!validateUUID(noteId) || !validateUUID(tagId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid note or tag ID",
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const assignment = await tx.noteTag.findFirst({ where: { noteId, tagId, userId } });
      if (!assignment) return { count: 0 };
      const deleted = await tx.noteTag.deleteMany({ where: { noteId, tagId, userId } });
      if (deleted.count > 0) await emitWebhookEvent(tx, userId, "tag.removed", { assignment });
      return deleted;
    });
    if (result.count === 0) {
      return res.status(404).json({ success: false, message: "Tag assignment not found" });
    }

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
    const { name } = req.body || {};
    const userId = req.user.id;

    if (
      !validateUUID(tagId) ||
      typeof name !== "string" ||
      !name.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid tagId and name are required",
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.tag.findFirst({ where: { id: tagId, userId } });
      if (!existing) return null;
      const tag = await tx.tag.update({ where: { id: tagId }, data: { name: name.trim() } });
      await emitWebhookEvent(tx, userId, "tag.renamed", { tag });
      return tag;
    });

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Tag not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Tag renamed successfully",
      data: updated,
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
