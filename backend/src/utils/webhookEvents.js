// Persist webhook events in the same transaction as the mutation that caused them.
// Delivery can then be handled by a separate worker without losing committed events.
const emitWebhookEvent = async (tx, userId, eventType, payload) => {
  const webhooks = await tx.webhook.findMany({
    where: { userId },
    select: { id: true, eventTypes: true },
  });
  const subscribed = webhooks.filter(({ eventTypes }) =>
    !Array.isArray(eventTypes) || eventTypes.includes("*") || eventTypes.includes(eventType));
  if (subscribed.length === 0) return 0;

  const result = await tx.webhookEvent.createMany({
    data: subscribed.map(({ id }) => ({ webhookId: id, eventType, payload })),
  });
  return result.count;
};

module.exports = { emitWebhookEvent };
