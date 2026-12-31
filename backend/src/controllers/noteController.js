
const prisma = require("../config/prisma");
const validateUUID = require("../utils/validateUUID");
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
      userId,
    } = req.query;

    // 2. Validate required user ID
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }

    if (!validateUUID(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID",
      });
    }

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

    // 5. Build database filters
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

    // 6. Calculate pagination
    const skip = (pageNumber - 1) * limitNumber;

    // 7. Fetch notes and total count
    const [notes, total] = await Promise.all([
      prisma.note.findMany({
        where,
        skip,
        take: limitNumber,
        orderBy: sortOptions[sort],
        include: {
          tags: {
            include: {
              tag: true,
            },
          },
        },
      }),

      prisma.note.count({ where }),
    ]);

    // 8. Pagination metadata
    const totalPages = Math.ceil(total / limitNumber);

    return res.status(200).json({
      success: true,
      data: notes,
      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total,
        totalPages,
        hasNextPage: pageNumber < totalPages,
        hasPreviousPage: pageNumber > 1,
      },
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

    if (!userId || title === undefined || content === undefined) {
      return res.status(400).json({
        success: false,
        message: "userId, title and content are required",
      });
    }

    if (!validateUUID(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID",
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

    const note = await prisma.note.create({
      data: { userId, title: title.trim(), content: content.trim() },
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
    if (!validateUUID(id)) return res.status(400).json({ success: false, message: "Invalid note ID" });
    const note = await prisma.note.findUnique({ where: { id } });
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
    const { title, content } = req.body;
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
    const existingNote = await prisma.note.findUnique({ where: { id } });
    if (!existingNote) return res.status(404).json({ success: false, message: "Note not found" });
    const updatedNote = await prisma.$transaction(async (tx) => {
      await tx.revision.create({ data: { noteId: id, content: existingNote.content } });
      return tx.note.update({ where: { id }, data });
    });
    return res.status(200).json({ success: true, message: "Note updated successfully", data: updatedNote });
  } catch (error) {
    console.error("Update note error:", error);
    return res.status(500).json({ success: false, message: "Failed to update note" });
  }
};

const deleteNote = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validateUUID(id)) return res.status(400).json({ success: false, message: "Invalid note ID" });
    await prisma.note.delete({ where: { id } });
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
    const { targetNoteId, userId } = req.body || {};

    if (!targetNoteId || !userId) {
      return res.status(400).json({
        success: false,
        message: "targetNoteId and userId are required",
      });
    }

    if (!validateUUID(noteId) || !validateUUID(targetNoteId) || !validateUUID(userId)) {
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

      return tx.noteLink.create({
        data: {
          sourceNoteId: noteId,
          targetNoteId,
          userId,
        },
      });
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
    const { userId } = req.query;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }

    if (!validateUUID(noteId) || !validateUUID(userId)) {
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
    const { userId } = req.query;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }

    if (!validateUUID(noteId) || !validateUUID(userId)) {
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
    const { userId } = req.query;
    if (!userId) return res.status(400).json({ success: false, message: "userId is required" });
    if (!validateUUID(noteId) || !validateUUID(targetNoteId) || !validateUUID(userId)) {
      return res.status(400).json({ success: false, message: "Invalid ID format" });
    }
    const result = await prisma.noteLink.deleteMany({ where: { sourceNoteId: noteId, targetNoteId, userId } });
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
    const { userId } = req.query;
    if (!userId) return res.status(400).json({ success: false, message: "userId is required" });
    if (!validateUUID(noteId) || !validateUUID(userId)) {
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
    const { userId } = req.query;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }

    if (!validateUUID(noteId) || !validateUUID(userId)) {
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
