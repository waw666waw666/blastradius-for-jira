// Synthetic scale benchmark: proves the graph+risk pipeline is real code,
// not a hard-coded demo path. Deterministic PRNG => reproducible numbers.
import { buildGraph } from './graph.js';
import { scoreRisk } from './risk.js';

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KINDS = ['issue', 'issue', 'issue', 'confluence', 'pull-request', 'incident'];
export function syntheticGraph(size, seed = 42) {
  const rand = mulberry32(seed);
  const root = { id: 'N0', kind: 'issue', title: 'Benchmark root', status: 'In Progress',
    assignee: 'Owner 0', source: 'benchmark', meta: { rollback: 'none' } };
  const nodes = [];
  const edges = [];
  for (let i = 1; i < size; i += 1) {
    const kind = KINDS[Math.floor(rand() * KINDS.length)];
    nodes.push({
      id: `N${i}`, kind, title: `Node ${i}`,
      status: rand() < 0.15 ? 'Blocked' : rand() < 0.3 ? 'Done' : 'In Progress',
      assignee: rand() < 0.2 ? null : `Owner ${Math.floor(rand() * 8)}`,
      reviewers: kind === 'pull-request' ? Math.floor(rand() * 3) : null,
      decisionReviewedAt: kind === 'confluence'
        ? new Date(Date.now() - Math.floor(rand() * 200) * 86400000).toISOString() : null,
      source: 'benchmark',
    });
    // Chain + shortcut edges: connected graph with realistic fan-out.
    edges.push({ from: `N${i - 1}`, to: `N${i}`, relation: 'relates to', source: 'benchmark' });
    if (i > 5 && rand() < 0.4) {
      edges.push({ from: 'N0', to: `N${i}`, relation: 'relates to', source: 'benchmark' });
    }
  }
  return { root, nodes, edges };
}

export function runBenchmark(sizes = [500, 2000, 10000]) {
  return sizes.map((size) => {
    const { root, nodes, edges } = syntheticGraph(size);
    const started = Date.now();
    // Benchmark the full pipeline without display truncation, then report
    // what the panel would keep under its caps.
    const graph = buildGraph(root, nodes, edges, { maxNodes: size, maxEdges: edges.length });
    const risk = scoreRisk(graph);
    const elapsedMs = Date.now() - started;
    return {
      inputNodes: size, inputEdges: edges.length,
      keptNodes: graph.nodes.length, findings: risk.findings.length,
      score: risk.score, elapsedMs,
      panelCap: 'Panel display caps at 120 nodes / 300 edges, closest-first (BFS).',
    };
  });
}
