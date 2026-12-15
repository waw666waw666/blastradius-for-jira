// Seed plan + offline demo graph. The same story drives both, so what a
// judge sees in the demo preview matches what seeding creates in Jira.
import { buildGraph } from './graph.js';
import { scoreRisk } from './risk.js';

export const SEED_LABEL = 'blastradius-seed';

// Issues created in an existing project (no project-admin scope needed).
// Markers make stale/unreviewed states demonstrable on a brand-new site,
// where real created/updated dates would all be "today". They are labeled
// as synthetic in the issue text itself.
export const SEED_ISSUES = [
  { ref: 'root', type: 'Task', summary: '[BlastRadius demo] Migrate checkout payments to new gateway',
    description: 'Synthetic demo data created by BlastRadius. Change the payment gateway integration.\nBlastRadius-Seed: rollback=none' },
  { ref: 'api', type: 'Task', summary: '[BlastRadius demo] Update payments API contract',
    description: 'Synthetic demo data. Contract change consumed by checkout and billing.' },
  { ref: 'billing', type: 'Task', summary: '[BlastRadius demo] Billing reconciliation for new gateway',
    description: 'Synthetic demo data. Reconciliation job must understand new settlement files.' },
  { ref: 'incident', type: 'Task', summary: '[BlastRadius demo] INC-42 checkout timeouts during peak',
    description: 'Synthetic demo data. Open incident in the same checkout path.' },
  { ref: 'docs', type: 'Task', summary: '[BlastRadius demo] Refresh runbook for gateway cutover',
    description: 'Synthetic demo data. Rollback plan: revert the feature flag and replay the settlement queue.' },
];
export const SEED_LINKS = [
  { from: 'root', to: 'api', type: 'Blocks' },
  { from: 'root', to: 'billing', type: 'Relates' },
  { from: 'root', to: 'incident', type: 'Relates' },
  { from: 'api', to: 'docs', type: 'Relates' },
];
// Remote links stand in for Confluence/Bitbucket objects a fresh site lacks.
// Titles/URLs are clearly synthetic; classification + stale logic run for real.
export const SEED_REMOTE_LINKS = [
  { issue: 'root', title: 'ADR-007: Payment gateway selection (Confluence, synthetic demo)',
    url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/1001/ADR-007',
    summary: 'BlastRadius-Seed: decision-reviewed=2025-01-15' },
  { issue: 'root', title: 'PR #128 checkout-gateway-migration (Bitbucket, synthetic demo)',
    url: 'https://bitbucket.org/demo/checkout/pull-requests/128',
    summary: 'BlastRadius-Seed: reviewers=0' },
  { issue: 'api', title: 'Payments API contract v2 (Confluence, synthetic demo)',
    url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/1002/API-v2',
    summary: 'BlastRadius-Seed: decision-reviewed=2026-11-20' },
];

export function demoGraph(now = new Date()) {
  const root = { id: 'DEMO-1', kind: 'issue', title: SEED_ISSUES[0].summary,
    status: 'In Progress', assignee: 'Alex Rivera', reporter: 'Alex Rivera',
    updatedAt: now.toISOString(), source: 'demo-seed', meta: { rollback: 'none' } };
  const nodes = [
    { id: 'DEMO-2', kind: 'issue', title: SEED_ISSUES[1].summary, status: 'In Progress',
      assignee: 'Alex Rivera', updatedAt: now.toISOString(), source: 'demo-seed' },
    { id: 'DEMO-3', kind: 'issue', title: SEED_ISSUES[2].summary, status: 'To Do',
      assignee: null, updatedAt: now.toISOString(), source: 'demo-seed' },
    { id: 'DEMO-4', kind: 'incident', title: SEED_ISSUES[3].summary, status: 'Open',
      assignee: 'Priya Nair', updatedAt: now.toISOString(), source: 'demo-seed' },
    { id: 'page-1001', kind: 'confluence', title: SEED_REMOTE_LINKS[0].title,
      status: 'Current', decisionReviewedAt: '2025-01-15', source: 'demo-seed' },
    { id: 'pr-128', kind: 'pull-request', title: SEED_REMOTE_LINKS[1].title,
      status: 'Open', reviewers: 0, source: 'demo-seed' },
    { id: 'restricted-1', kind: 'issue', title: 'Should never be shown', restricted: true,
      source: 'demo-seed' },
  ];
  const edges = [
    { from: 'DEMO-1', to: 'DEMO-2', relation: 'blocks', source: 'issue-link' },
    { from: 'DEMO-1', to: 'DEMO-3', relation: 'relates to', source: 'issue-link' },
    { from: 'DEMO-1', to: 'DEMO-4', relation: 'relates to', source: 'issue-link' },
    { from: 'DEMO-1', to: 'page-1001', relation: 'decision basis', source: 'remote-link' },
    { from: 'DEMO-1', to: 'pr-128', relation: 'implemented by', source: 'remote-link' },
    { from: 'DEMO-2', to: 'restricted-1', relation: 'relates to', source: 'issue-link' },
  ];
  const graph = buildGraph(root, nodes, edges);
  return { graph, risk: scoreRisk(graph, { now }), demo: true };
}
