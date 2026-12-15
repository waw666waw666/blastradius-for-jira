import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph, classifyRemoteLink, parseSeedMarkers, redactNode } from '../src/lib/graph.js';
import { scoreRisk } from '../src/lib/risk.js';
import { demoGraph, SEED_ISSUES, SEED_LINKS, SEED_REMOTE_LINKS } from '../src/lib/seed.js';
import { runBenchmark, syntheticGraph } from '../src/lib/benchmark.js';

const NOW = new Date('2026-12-11T00:00:00Z');

test('classifyRemoteLink: confluence / bitbucket PR / incident / remote', () => {
  assert.equal(classifyRemoteLink({ object: { url: 'https://x.atlassian.net/wiki/spaces/A/pages/1' } }), 'confluence');
  assert.equal(classifyRemoteLink({ object: { url: 'https://bitbucket.org/a/b/pull-requests/9' } }), 'pull-request');
  assert.equal(classifyRemoteLink({ object: { url: 'https://status.example.com/incident/3' } }), 'incident');
  assert.equal(classifyRemoteLink({ object: { url: 'https://example.com/doc' } }), 'remote');
});

test('parseSeedMarkers extracts stale/reviewers/rollback', () => {
  const m = parseSeedMarkers('x\nBlastRadius-Seed: decision-reviewed=2025-01-15; reviewers=0');
  assert.equal(m['decision-reviewed'], '2025-01-15');
  assert.equal(m.reviewers, '0');
  assert.deepEqual(parseSeedMarkers('nothing'), {});
});

test('restricted nodes never leak title/url/people', () => {
  const n = redactNode({ id: 'X-1', kind: 'issue', title: 'Secret plan', url: 'https://x',
    assignee: 'Hidden Person', restricted: true });
  assert.equal(n.title, 'Restricted item');
  assert.equal(n.url, null);
  assert.equal(n.assignee, null);
});

test('buildGraph dedupes, BFS-truncates closest-first, counts people', () => {
  const root = { id: 'A', kind: 'issue', title: 'root', assignee: 'Sam' };
  const nodes = [
    { id: 'B', kind: 'issue', title: 'b', assignee: 'Sam' },
    { id: 'B', kind: 'issue', title: 'dupe' },
    { id: 'C', kind: 'confluence', title: 'c' },
    { id: 'D', kind: 'issue', title: 'far' },
    { id: 'ORPHAN', kind: 'issue', title: 'unreachable' },
  ];
  const edges = [
    { from: 'A', to: 'B', relation: 'relates' },
    { from: 'A', to: 'B', relation: 'relates' },
    { from: 'A', to: 'C', relation: 'decision' },
    { from: 'B', to: 'D', relation: 'relates' },
  ];
  const g = buildGraph(root, nodes, edges, { maxNodes: 3, maxEdges: 10 });
  assert.deepEqual(g.nodes.map((n) => n.id), ['A', 'B', 'C']);
  assert.equal(g.truncated.nodes, 1); // D dropped, orphan excluded entirely
  assert.equal(g.edges.length, 2);
  assert.equal(g.people[0].name, 'Sam');
});

test('demo graph fires stale + unreviewed + incident + no-rollback, score capped sane', () => {
  const { graph, risk } = demoGraph(NOW);
  const rules = risk.findings.map((f) => f.rule);
  for (const expected of ['stale-decision', 'unreviewed-pr', 'open-incident', 'no-rollback', 'restricted-context']) {
    assert.ok(rules.includes(expected), `missing ${expected}: ${rules}`);
  }
  assert.ok(risk.score >= 60 && risk.score <= 100, `score ${risk.score}`);
  assert.equal(risk.level, 'High');
  const restricted = graph.nodes.find((n) => n.restricted);
  assert.equal(restricted.title, 'Restricted item');
});

test('changing the graph changes the score (not hard-coded)', () => {
  const cleanRoot = { id: 'A', kind: 'issue', title: 'ok', status: 'In Progress',
    assignee: 'Sam', meta: { descriptionText: 'Rollback plan: revert flag.' } };
  const freshPage = { id: 'P', kind: 'confluence', title: 'ADR', decisionReviewedAt: '2026-12-01' };
  const clean = scoreRisk(buildGraph(cleanRoot, [freshPage],
    [{ from: 'A', to: 'P', relation: 'decision' }]), { now: NOW });
  assert.equal(clean.score, 0);
  assert.equal(clean.level, 'Clear');
  const stale = scoreRisk(buildGraph(cleanRoot,
    [{ ...freshPage, decisionReviewedAt: '2025-01-01' }],
    [{ from: 'A', to: 'P', relation: 'decision' }]), { now: NOW });
  assert.equal(stale.score, 25);
});

test('empty graph: no decision record + no rollback only', () => {
  const root = { id: 'A', kind: 'issue', title: 'lonely', status: 'To Do', meta: {} };
  const risk = scoreRisk(buildGraph(root, [], []), { now: NOW });
  assert.deepEqual(risk.findings.map((f) => f.rule).sort(),
    ['no-decision-record', 'no-rollback']);
});

test('seed plan is internally consistent', () => {
  const refs = new Set(SEED_ISSUES.map((i) => i.ref));
  for (const l of SEED_LINKS) { assert.ok(refs.has(l.from)); assert.ok(refs.has(l.to)); }
  for (const r of SEED_REMOTE_LINKS) assert.ok(refs.has(r.issue));
  assert.equal(SEED_ISSUES.length, 5);
});

test('benchmark: 500/2000/10000 all complete, deterministic score', () => {
  const results = runBenchmark([500, 2000, 10000]);
  assert.deepEqual(results.map((r) => r.inputNodes), [500, 2000, 10000]);
  for (const r of results) {
    assert.equal(r.keptNodes, r.inputNodes);
    assert.ok(r.elapsedMs >= 0);
    assert.ok(r.score >= 0 && r.score <= 100);
  }
  const again = runBenchmark([500]);
  assert.equal(again[0].score, results[0].score);
  const { nodes, edges } = syntheticGraph(100);
  assert.equal(nodes.length, 99);
  assert.ok(edges.length >= 99);
});
