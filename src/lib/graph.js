// Pure graph logic for BlastRadius. No Forge imports: unit-testable locally.
//
// Node shape (normalized):
// { id, kind: 'issue'|'confluence'|'pull-request'|'incident'|'person'|'remote',
//   title, url, status, updatedAt, assignee, reporter, reviewers,
//   decisionReviewedAt, restricted, source, meta }
// Edge shape: { from, to, relation, source, updatedAt }

export const LIMITS = { maxNodes: 120, maxEdges: 300, maxLinkedFetch: 25 };

export function classifyRemoteLink(link = {}) {
  const url = String(link.object?.url || link.url || '');
  const title = String(link.object?.title || link.title || '');
  const hay = `${url} ${title}`.toLowerCase();
  if (/bitbucket\.org/.test(hay) && /pull-request/.test(hay)) return 'pull-request';
  if (/\/wiki\/|confluence/.test(hay)) return 'confluence';
  if (/incident|statuspage|opsgenie|pagerduty/.test(hay)) return 'incident';
  if (/pull[- ]request|\bpr #?\d+/.test(hay)) return 'pull-request';
  return 'remote';
}

// Seed/demo metadata is carried transparently in text markers, e.g.
// "BlastRadius-Seed: decision-reviewed=2025-01-15; reviewers=0; rollback=none"
// Real Jira/Confluence dates always win over markers when present.
export function parseSeedMarkers(text = '') {
  const out = {};
  const m = String(text).match(/BlastRadius-Seed:\s*([^\n]+)/i);
  if (!m) return out;
  for (const part of m[1].split(';')) {
    const [k, ...rest] = part.split('=');
    if (!k || !rest.length) continue;
    out[k.trim()] = rest.join('=').trim();
  }
  return out;
}

export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  let out = node.text || '';
  for (const child of node.content || []) out += `${adfToText(child)} `;
  return out;
}

export function redactNode(node) {
  if (!node?.restricted) return node;
  // Permission-aware: a restricted item reveals existence only, never title/url/people.
  return {
    id: node.id, kind: node.kind || 'issue', title: 'Restricted item',
    url: null, status: 'Restricted', updatedAt: null, assignee: null,
    reporter: null, reviewers: null, decisionReviewedAt: null,
    restricted: true, source: node.source || 'permission-check', meta: {},
  };
}

export function buildGraph(root, nodes = [], edges = [], limits = LIMITS) {
  const byId = new Map();
  const add = (n) => {
    if (!n?.id || byId.has(n.id)) return;
    byId.set(n.id, redactNode({ meta: {}, ...n }));
  };
  add(root);
  for (const n of nodes) add(n);

  const seenEdge = new Set();
  const keptEdges = [];
  for (const e of edges) {
    if (!byId.has(e.from) || !byId.has(e.to) || e.from === e.to) continue;
    const key = `${e.from}|${e.to}|${e.relation}`;
    if (seenEdge.has(key)) continue;
    seenEdge.add(key);
    keptEdges.push(e);
  }

  // Breadth-first from root so truncation keeps the closest blast radius.
  const adjacency = new Map();
  for (const e of keptEdges) {
    if (!adjacency.has(e.from)) adjacency.set(e.from, []);
    if (!adjacency.has(e.to)) adjacency.set(e.to, []);
    adjacency.get(e.from).push(e.to);
    adjacency.get(e.to).push(e.from);
  }
  const depth = new Map([[root.id, 0]]);
  const queue = [root.id];
  while (queue.length) {
    const id = queue.shift();
    for (const next of adjacency.get(id) || []) {
      if (!depth.has(next)) { depth.set(next, depth.get(id) + 1); queue.push(next); }
    }
  }
  const ordered = [...byId.values()]
    .filter((n) => depth.has(n.id))
    .sort((a, b) => (depth.get(a.id) - depth.get(b.id)) || String(a.id).localeCompare(String(b.id)));
  const truncatedNodes = Math.max(0, ordered.length - limits.maxNodes);
  const kept = ordered.slice(0, limits.maxNodes);
  const keptIds = new Set(kept.map((n) => n.id));
  const finalEdges = keptEdges
    .filter((e) => keptIds.has(e.from) && keptIds.has(e.to))
    .slice(0, limits.maxEdges);

  const counts = {};
  for (const n of kept) counts[n.kind] = (counts[n.kind] || 0) + 1;
  const people = {};
  for (const n of kept) {
    if (n.restricted) continue;
    for (const person of [n.assignee, n.reporter]) {
      if (person) people[person] = (people[person] || 0) + 1;
    }
  }
  return {
    rootId: root.id,
    nodes: kept.map((n) => ({ ...n, depth: depth.get(n.id) })),
    edges: finalEdges,
    counts,
    people: Object.entries(people).map(([name, touches]) => ({ name, touches }))
      .sort((a, b) => b.touches - a.touches),
    truncated: { nodes: truncatedNodes, edges: Math.max(0, keptEdges.length - finalEdges.length) },
    limits,
  };
}

export function daysBetween(fromIso, now = new Date()) {
  if (!fromIso) return null;
  const t = new Date(fromIso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.floor((now.getTime() - t) / 86400000);
}
