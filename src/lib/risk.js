// Deterministic, explainable risk scoring. No LLM, no black box:
// every point traces to a named rule, an evidence node, and a fix.
import { daysBetween } from './graph.js';

export const RULES = [
  { id: 'stale-decision', points: 25, label: 'Stale decision basis (>90 days)' },
  { id: 'aging-decision', points: 12, label: 'Aging decision basis (45–90 days)' },
  { id: 'no-decision-record', points: 10, label: 'No linked decision record' },
  { id: 'unreviewed-pr', points: 18, label: 'Pull request with no reviewers' },
  { id: 'open-incident', points: 20, label: 'Linked incident still open' },
  { id: 'blocked-dependency', points: 12, label: 'Blocked dependency in radius' },
  { id: 'single-owner', points: 12, label: 'Single-owner concentration' },
  { id: 'unassigned-work', points: 8, label: 'Unassigned linked work' },
  { id: 'no-rollback', points: 15, label: 'No rollback note found' },
  { id: 'overdue-linked', points: 10, label: 'Overdue linked work' },
  { id: 'restricted-context', points: 6, label: 'Restricted context you cannot see' },
  { id: 'wide-fanout', points: 10, label: 'Wide fan-out (15+ connected items)' },
];

const DONE = /done|resolved|closed|merged|complete/i;
const BLOCKED = /blocked|impediment/i;

export function scoreRisk(graph, { now = new Date(), rootText = '' } = {}) {
  const findings = [];
  const add = (ruleId, node, evidence, recommendation) => {
    const rule = RULES.find((r) => r.id === ruleId);
    findings.push({
      rule: ruleId, label: rule.label, points: rule.points,
      nodeId: node?.id || graph.rootId,
      nodeTitle: node?.restricted ? 'Restricted item' : (node?.title || 'This issue'),
      evidence, recommendation,
    });
  };
  const nodes = graph.nodes;
  const root = nodes.find((n) => n.id === graph.rootId);
  const rootActive = !DONE.test(root?.status || '');
  const decisions = nodes.filter((n) => n.kind === 'confluence');

  for (const page of decisions) {
    if (page.restricted || !rootActive) continue;
    const reviewed = page.decisionReviewedAt || page.updatedAt;
    const age = daysBetween(reviewed, now);
    if (age === null) continue;
    if (age > 90) add('stale-decision', page,
      `Decision basis last reviewed/updated ${age} days ago while this issue is still active.`,
      'Re-confirm the decision with its owner, or link the newer decision page.');
    else if (age >= 45) add('aging-decision', page,
      `Decision basis is ${age} days old.`,
      'Ask the decision owner to re-confirm before shipping.');
  }
  if (!decisions.length) add('no-decision-record', root,
    'No Confluence decision page is linked to this issue.',
    'Link the decision record (ADR/RFC) so reviewers can check the basis.');

  for (const pr of nodes.filter((n) => n.kind === 'pull-request')) {
    if (!DONE.test(pr.status || '') && Number(pr.reviewers) === 0) {
      add('unreviewed-pr', pr, 'Linked pull request has 0 reviewers recorded.',
        'Add at least one reviewer who owns an affected area.');
    }
  }
  for (const inc of nodes.filter((n) => n.kind === 'incident')) {
    if (!DONE.test(inc.status || '')) add('open-incident', inc,
      `Linked incident status: ${inc.status || 'open'}.`,
      'Coordinate with the incident owner before changing this area.');
  }
  for (const n of nodes) {
    if (n.id !== graph.rootId && BLOCKED.test(n.status || '')) {
      add('blocked-dependency', n, `Linked item status: ${n.status}.`,
        'Clear or re-sequence the blocked dependency first.');
    }
    if (n.kind === 'issue' && n.id !== graph.rootId && !n.restricted
        && !n.assignee && !DONE.test(n.status || '')) {
      add('unassigned-work', n, 'Linked open issue has no assignee.',
        'Assign an owner or explicitly accept the gap.');
    }
    const overdueDays = n.meta?.dueDate ? -daysBetween(n.meta.dueDate, now) : null;
    if (overdueDays !== null && overdueDays > 0 && !DONE.test(n.status || '')) {
      add('overdue-linked', n, `Due date passed ${overdueDays} day(s) ago.`,
        'Re-plan the date or descope before this change lands.');
    }
  }
  const owners = graph.people.filter((p) => p.touches >= 3);
  const distinctOwners = new Set(nodes.filter((n) => n.assignee).map((n) => n.assignee));
  if (owners.length && distinctOwners.size === 1) {
    add('single-owner', root,
      `${owners[0].name} touches ${owners[0].touches} items and is the only assignee in the radius.`,
      'Add a second owner/reviewer so knowledge is not single-threaded.');
  }
  const text = `${rootText} ${root?.meta?.descriptionText || ''}`.toLowerCase();
  const rollbackMarker = root?.meta?.rollback;
  if (rollbackMarker === 'none' || (text && !/rollback|roll back|revert plan|backout/.test(text))) {
    add('no-rollback', root, 'No rollback/backout note found in the issue description.',
      'Add a one-line rollback plan (flag, revert, or migration reversal).');
  }
  const restricted = nodes.filter((n) => n.restricted);
  if (restricted.length) add('restricted-context', restricted[0],
    `${restricted.length} connected item(s) are not visible to you; titles are withheld.`,
    'Ask an owner of the restricted item to confirm impact.');
  if (nodes.length >= 15) add('wide-fanout', root,
    `${nodes.length} connected items in the visible radius.`,
    'Split the change or stage it behind a flag.');

  // Cap repeated rules so one noisy category cannot saturate the score.
  const perRule = {};
  const capped = [];
  for (const f of findings.sort((a, b) => b.points - a.points)) {
    perRule[f.rule] = (perRule[f.rule] || 0) + 1;
    if (perRule[f.rule] <= 2) capped.push(f);
  }
  const score = Math.min(100, capped.reduce((s, f) => s + f.points, 0));
  const level = score >= 60 ? 'High' : score >= 30 ? 'Medium' : score > 0 ? 'Low' : 'Clear';
  return { score, level, findings: capped, rules: RULES };
}
