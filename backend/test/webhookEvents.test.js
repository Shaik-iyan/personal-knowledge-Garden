const test = require("node:test");
const assert = require("node:assert/strict");
const { emitWebhookEvent } = require("../src/utils/webhookEvents");

test("webhook event is copied to each webhook for the owner", async () => {
  let query;
  let created;
  const tx = {
    webhook: {
      findMany: async args => {
        query = args;
        return [{ id: "webhook-1" }, { id: "webhook-2" }];
      },
    },
    webhookEvent: {
      createMany: async args => {
        created = args;
        return { count: args.data.length };
      },
    },
  };
  const payload = { note: { id: "note-1", title: "Hello" } };

  const count = await emitWebhookEvent(tx, "owner-1", "note.created", payload);

  assert.equal(count, 2);
  assert.deepEqual(query, { where: { userId: "owner-1" }, select: { id: true } });
  assert.deepEqual(created.data, [
    { webhookId: "webhook-1", eventType: "note.created", payload },
    { webhookId: "webhook-2", eventType: "note.created", payload },
  ]);
});

test("event writer skips createMany when the user has no webhooks", async () => {
  let createManyCalled = false;
  const tx = {
    webhook: { findMany: async () => [] },
    webhookEvent: { createMany: async () => { createManyCalled = true; return { count: 0 }; } },
  };

  assert.equal(await emitWebhookEvent(tx, "owner-1", "note.created", {}), 0);
  assert.equal(createManyCalled, false);
});
