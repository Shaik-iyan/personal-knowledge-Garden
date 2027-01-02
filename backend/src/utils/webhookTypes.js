const WEBHOOK_EVENT_TYPES = Object.freeze([
  "note.created",
  "note.updated",
  "note.deleted",
  "note.linked",
  "note.unlinked",
  "tag.created",
  "tag.renamed",
  "tag.assigned",
  "tag.removed",
]);

module.exports = { WEBHOOK_EVENT_TYPES };
