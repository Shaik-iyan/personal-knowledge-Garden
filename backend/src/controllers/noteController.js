
const prisma = require("../config/prisma");
const validateUUID = require("../utils/validateUUID");
const { emitWebhookEvent } = require("../utils/webhookEvents");
const {
  buildAdjacencyList,
  breadthFirstTraversal,
  depthFirstTraversal,
} = require("../utils/graphEngine");

const getAllNotes = async (req, res) => {
  try {
    // 1. Read query parameters
    const {
      page = "1",
      limit = "10",
      q = "",
      tag,
      sort = "newest",
      cursor,
    } = req.query;
    const userId = req.user.id;

    if (typeof q !== "string" || (tag !== undefined && typeof tag !== "string")) {
      return res.status(400).json({
        success: false,
        message: "q and tag must be strings",
      });
    }

    // 3. Validate pagination
    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    if (
      !Number.isInteger(pageNumber) ||
      !Number.isInteger(limitNumber) ||
      pageNumber < 1 ||
      limitNumber < 1 ||
      limitNumber > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid page or limit",
      });
    }

    // 4. Validate sorting
    const sortOptions = {
      newest: { createdAt: "desc" },
      oldest: { createdAt: "asc" },
      updated: { updatedAt: "desc" },
    };

    if (!Object.prototype.hasOwnProperty.call(sortOptions, sort)) {
      return res.status(400).json({
        success: false,
        message: "Invalid sort option",
      });
    }

    // Build the tenant-scoped filter once so the list and count use identical criteria.
    const where = {
      userId,
      ...(q.trim() && {
        OR: [
          {
            title: {
              contains: q.trim(),
              mode: "insensitive",
            },
          },
          {
            content: {
              contains: q.trim(),
              mode: "insensitive",
            },
          },
        ],
      }),

      ...(tag && {
        tags: {
          some: {
            tag: {
              name: {
                equals: tag,
                mode: "insensitive",
              },
            },
          },
        },
      }),
    };

    const orderField = sort === "updated" ? "updatedAt" : "createdAt";
    const direction = sort === "oldest" ? "asc" : "desc";
    const orderBy = [{ [orderField]: direction }, { id: direction }];
    const include = { tags: { include: { tag: true } } };

    // Cursor mode uses a timestamp/id keyset, so later pages don't scan and discard
    // all earlier rows as OFFSET pagination does. Legacy page mode stays supported.
    if (cursor !== undefined) {
      if (typeof cursor !== "string" || cursor.length > 128) {
        return res.status(400).json({ success: false, message: "Invalid cursor" });
      }
      let anchor;
      try {
        const decoded = Buffer.from(cursor, "base64url").toString("utf8").split("|");
        if (decoded.length !== 2 || !validateUUID(decoded[1]) || !Number.isFinite(Date.parse(decoded[0]))) throw new Error("bad cursor");
        anchor = { time: new Date(decoded[0]), id: decoded[1] };
      } catch {
        return res.status(400).json({ success: false, message: "Invalid cursor" });
      }
      const comparison = direction === "asc" ? "gt" : "lt";
      const timestamp = { [comparison]: anchor.time };
      where.AND = [
        ...(where.AND || []),
        { OR: [{ [orderField]: timestamp }, { [orderField]: anchor.time, id: { [comparison]: anchor.id } }] },
      ];
      const rows = await prisma.note.findMany({ where, take: limitNumber + 1, orderBy, include });
      const hasNextPage = rows.length > limitNumber;
      const notes = rows.slice(0, limitNumber);
      const last = notes[notes.length - 1];
      const nextCursor = hasNextPage && last
        ? Buffer.from(`${last[orderField].toISOString()}|${last.id}`).toString("base64url")
        : null;
      return res.status(200).json({ success: true, data: notes, pagination: { limit: limitNumber, hasNextPage, nextCursor } });
    }

    const skip = (pageNumber - 1) * limitNumber;
    const [notes, total] = await Promise.all([
      prisma.note.findMany({ where, skip, take: limitNumber, orderBy, include }),
      prisma.note.count({ where }),
    ]);
    const totalPages = Math.ceil(total / limitNumber);
    return res.status(200).json({ success: true, data: notes, pagination: {
      page: pageNumber, limit: limitNumber, total, totalPages,
      hasNextPage: pageNumber < totalPages, hasPreviousPage: pageNumber > 1,
    } });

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
    const { title, content } = req.body || {};
    const userId = req.user.id;

    if (title === undefined || content === undefined) {
      return res.status(400).json({
        success: false,
        message: "title and content are required",
      });
    }

    if (
      typeof title !== "string" ||
      typeof content !== "string" ||
      !title.trim() ||
      !content.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Title and content must be non-empty strings",
      });
    }

    const note = await prisma.$transaction(async (tx) => {
      const created = await tx.note.create({
        data: { userId, title: title.trim(), content: content.trim() },
      });
      await emitWebhookEvent(tx, userId, "note.created", { note: created });
      return created;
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
    const userId = req.user.id;
    if (!validateUUID(id)) return res.status(400).json({ success: false, message: "Invalid note ID" });
    const note = await prisma.note.findFirst({ where: { id, userId } });
    if (!note) return res.status(404).json({ success: false, message: "Note not found" });
    return res.status(200).json({ success: true, data: note });
  } catch (error) {
    console.error("Get note error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch note" });
  }
};

const updateNote = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content } = req.body || {};
    const userId = req.user.id;
    if (!validateUUID(id)) return res.status(400).json({ success: false, message: "Invalid note ID" });
    if (title === undefined && content === undefined) {
      return res.status(400).json({ success: false, message: "Provide title or content to update" });
    }
    if ((title !== undefined && (typeof title !== "string" || !title.trim())) ||
        (content !== undefined && (typeof content !== "string" || !content.trim()))) {
      return res.status(400).json({ success: false, message: "Title and content must be non-empty strings" });
    }
    const data = {};
    if (title !== undefined) data.title = title.trim();
    if (content !== undefined) data.content = content.trim();
    const updatedNote = await prisma.$transaction(async (tx) => {
      const existingNote = await tx.note.findFirst({ where: { id, userId } });
      if (!existingNote) return null;
      await tx.revision.create({ data: { noteId: id, content: existingNote.content } });
      const updated = await tx.note.update({ where: { id }, data });
      await emitWebhookEvent(tx, userId, "note.updated", { note: updated });
      return updated;
    });
    if (!updatedNote) return res.status(404).json({ success: false, message: "Note not found" });
    return res.status(200).json({ success: true, message: "Note updated successfully", data: updatedNote });
  } catch (error) {
    console.error("Update note error:", error);
    return res.status(500).json({ success: false, message: "Failed to update note" });
  }
};

const deleteNote = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    if (!validateUUID(id)) return res.status(400).json({ success: false, message: "Invalid note ID" });
    const result = await prisma.$transaction(async (tx) => {
      const note = await tx.note.findFirst({ where: { id, userId } });
      if (!note) return { count: 0 };
      const deleted = await tx.note.deleteMany({ where: { id, userId } });
      if (deleted.count > 0) await emitWebhookEvent(tx, userId, "note.deleted", { note });
      return deleted;
    });
    if (result.count === 0) return res.status(404).json({ success: false, message: "Note not found" });
    return res.status(200).json({ success: true, message: "Note deleted successfully" });
  } catch (error) {
    console.error("Delete note error:", error);
    if (error.code === "P2025") return res.status(404).json({ success: false, message: "Note not found" });
    return res.status(500).json({ success: false, message: "Failed to delete note" });
  }
};

const createNoteLink = async (req, res) => {
  try {
    const { noteId } = req.params || {};
    const { targetNoteId } = req.body || {};
    const userId = req.user.id;

    if (!targetNoteId) {
      return res.status(400).json({
        success: false,
        message: "targetNoteId is required",
      });
    }

    if (!validateUUID(noteId) || !validateUUID(targetNoteId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ID format",
      });
    }

    if (noteId.toLowerCase() === targetNoteId.toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: "A note cannot link to itself",
      });
    }

    // Validate ownership and create the edge as one database transaction.
    const link = await prisma.$transaction(async (tx) => {
      const ownedNotes = await tx.note.findMany({
        where: {
          id: { in: [noteId, targetNoteId] },
          userId,
        },
        select: { id: true },
      });

      if (ownedNotes.length !== 2) return null;

      const link = await tx.noteLink.create({
        data: {
          sourceNoteId: noteId,
          targetNoteId,
          userId,
        },
      });
      await emitWebhookEvent(tx, userId, "note.linked", { link });
      return link;
    });

    if (!link) {
      return res.status(404).json({
        success: false,
        message: "Source or target note not found",
      });
    }

    return res.status(201).json({
      success: true,
      data: link,
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "This note link already exists",
      });
    }

    if (error.code === "P2003") {
      return res.status(404).json({
        success: false,
        message: "Source or target note not found",
      });
    }

    console.error("Create note link error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create note link",
    });
  }
};

const getOutgoingLinks = async (req, res) => {
  try {
    const { noteId } = req.params;
    const userId = req.user.id;

    if (!validateUUID(noteId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ID format",
      });
    }

    const note = await prisma.note.findFirst({
      where: { id: noteId, userId },
    });

    if (!note) {
      return res.status(404).json({
        success: false,
        message: "Note not found",
      });
    }

    const links = await prisma.noteLink.findMany({
      where: {
        sourceNoteId: noteId,
        userId,
      },
      include: {
        target: true,
      },
    });

    return res.status(200).json({
      success: true,
      data: links,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch outgoing links",
    });
  }
};

const getBacklinks = async (req, res) => {
  try {
    const { noteId } = req.params;
    const userId = req.user.id;

    if (!validateUUID(noteId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ID format",
      });
    }

    const note = await prisma.note.findFirst({
      where: { id: noteId, userId },
    });

    if (!note) {
      return res.status(404).json({
        success: false,
        message: "Note not found",
      });
    }

    const links = await prisma.noteLink.findMany({
      where: {
        targetNoteId: noteId,
        userId,
      },
      include: {
        source: true,
      },
    });

    return res.status(200).json({
      success: true,
      data: links,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch backlinks",
    });
  }
};

const deleteNoteLink = async (req, res) => {
  try {
    const { noteId, targetNoteId } = req.params;
    const userId = req.user.id;
    if (!validateUUID(noteId) || !validateUUID(targetNoteId)) {
      return res.status(400).json({ success: false, message: "Invalid ID format" });
    }
    const result = await prisma.$transaction(async (tx) => {
      const link = await tx.noteLink.findFirst({ where: { sourceNoteId: noteId, targetNoteId, userId } });
      if (!link) return { count: 0 };
      const deleted = await tx.noteLink.deleteMany({ where: { sourceNoteId: noteId, targetNoteId, userId } });
      if (deleted.count > 0) await emitWebhookEvent(tx, userId, "note.unlinked", { link });
      return deleted;
    });
    if (result.count === 0) return res.status(404).json({ success: false, message: "Note link not found" });
    return res.status(200).json({ success: true, message: "Note link deleted successfully" });
  } catch (error) {
    console.error("Delete note link error:", error);
    return res.status(500).json({ success: false, message: "Failed to delete note link" });
  }
};

const getNoteRevisions = async (req, res) => {
  try {
    const { noteId } = req.params;
    const userId = req.user.id;
    if (!validateUUID(noteId)) {
      return res.status(400).json({ success: false, message: "Invalid ID format" });
    }
    const note = await prisma.note.findFirst({ where: { id: noteId, userId }, select: { id: true } });
    if (!note) return res.status(404).json({ success: false, message: "Note not found" });
    const revisions = await prisma.revision.findMany({ where: { noteId }, orderBy: { createdAt: "desc" } });
    return res.status(200).json({ success: true, data: revisions });
  } catch (error) {
    console.error("Get note revisions error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch revisions" });
  }
};


const traverseNotes = (algorithm) => async (req, res) => {
  try {
    const { noteId } = req.params;
    const userId = req.user.id;

    if (!validateUUID(noteId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ID format",
      });
    }

    const startNote = await prisma.note.findFirst({
      where: { id: noteId, userId },
    });

    if (!startNote) {
      return res.status(404).json({
        success: false,
        message: "Starting note not found",
      });
    }

    // Get all links belonging to this user
    const links = await prisma.noteLink.findMany({
      where: { userId },
      select: {
        sourceNoteId: true,
        targetNoteId: true,
      },
    });

    const graph = buildAdjacencyList(links);
    const traversalOrder = algorithm(graph, noteId);

    const notes = await prisma.note.findMany({
      where: {
        id: { in: traversalOrder },
        userId,
      },
    });

    const noteMap = new Map(notes.map(note => [note.id, note]));

    return res.status(200).json({
      success: true,
      data: traversalOrder.map(id => noteMap.get(id)).filter(Boolean),
    });

  } catch (error) {
    console.error("Graph traversal error:", error);

    return res.status(500).json({
      success: false,
      message: "Graph traversal failed",
    });
  }
};

const getBFS = traverseNotes(breadthFirstTraversal);
const getDFS = traverseNotes(depthFirstTraversal);


module.exports = {
  getAllNotes,
  createNote,
  getNoteById,
   updateNote,
   deleteNote,createNoteLink,
   getOutgoingLinks,getBacklinks,
   deleteNoteLink,getNoteRevisions,getBFS,getDFS
};
