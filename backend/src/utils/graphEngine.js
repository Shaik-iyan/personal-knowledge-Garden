/**
 * Build an adjacency list for a directed graph from note link rows.
 * Isolated nodes are represented too when supplied through nodeIds.
 */
const buildAdjacencyList = (links, nodeIds = []) => {
  const adjacency = new Map();

  for (const nodeId of nodeIds) adjacency.set(nodeId, []);

  for (const { sourceNoteId, targetNoteId } of links) {
    if (!adjacency.has(sourceNoteId)) adjacency.set(sourceNoteId, []);
    if (!adjacency.has(targetNoteId)) adjacency.set(targetNoteId, []);
    adjacency.get(sourceNoteId).push(targetNoteId);
  }

  return adjacency;
};

const breadthFirstTraversal = (adjacency, startNodeId) => {
  const queue = [startNodeId];
  const visited = new Set([startNodeId]);
  const order = [];

  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    if (current !== startNodeId) order.push(current);

    for (const neighbor of adjacency.get(current) || []) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
  }

  return order;
};

const depthFirstTraversal = (adjacency, startNodeId) => {
  const stack = [startNodeId];
  const visited = new Set();
  const order = [];

  while (stack.length > 0) {
    const current = stack.pop();
    if (visited.has(current)) continue;
    visited.add(current);
    if (current !== startNodeId) order.push(current);

    const neighbors = adjacency.get(current) || [];
    // Reverse insertion order so DFS follows the same neighbor ordering as BFS.
    for (let index = neighbors.length - 1; index >= 0; index -= 1) {
      if (!visited.has(neighbors[index])) stack.push(neighbors[index]);
    }
  }

  return order;
};

module.exports = {
  buildAdjacencyList,
  breadthFirstTraversal,
  depthFirstTraversal,
};
