import ResolverModule from '@forge/resolver';
import apiModule, { route } from '@forge/api';

// @forge/resolver and @forge/api ship CommonJS; under the Forge bundler the
// default import can arrive as the module namespace object, so unwrap .default
// when present (live error 2026-12-17: "out_namespaceObject is not a constructor").
const Resolver = ResolverModule?.default ?? ResolverModule;
const api = apiModule?.default ?? apiModule;
import {
  LIMITS, adfToText, buildGraph, classifyRemoteLink, parseSeedMarkers,
} from './lib/graph.js';
import { scoreRisk } from './lib/risk.js';
import {
  SEED_ISSUES, SEED_LABEL, SEED_LINKS, SEED_REMOTE_LINKS, demoGraph,
} from './lib/seed.js';
import { runBenchmark } from './lib/benchmark.js';

const resolver = new Resolver();
const FIELDS = 'summary,status,assignee,reporter,issuetype,priority,duedate,'
  + 'updated,created,description,labels,issuelinks,subtasks,parent';

async function jira(path, options) {
  const res = await api.asUser().requestJira(route`${path}`, options);
  return res;
}
async function jiraJson(path, options) {
  const res = await jira(path, options);
  if (!res.ok) throw new Error(`Jira ${res.status} for ${path}`);
  return res.json();
}

function issueNode(issue, source = 'jira-api') {
  const f = issue.fields || {};
  const text = adfToText(f.description);
  const markers = parseSeedMarkers(text);
  return {
    id: issue.key, kind: /incident/i.test(f.issuetype?.name || '') ? 'incident' : 'issue',
    title: f.summary || issue.key, status: f.status?.name || 'Unknown',
    assignee: f.assignee?.displayName || null,
    reporter: f.reporter?.displayName || null,
    updatedAt: f.updated || null, source,
    meta: { dueDate: f.duedate || null, descriptionText: text.slice(0, 4000),
      rollback: markers.rollback || null, priority: f.priority?.name || null },
  };
}

async function remoteLinkNodes(issueKey) {
  const nodes = []; const edges = [];
  let links = [];
  try { links = await jiraJson(`/rest/api/3/issue/${issueKey}/remotelink`); }
  catch { return { nodes, edges }; } // linking may be disabled: degrade, don't fail
  for (const link of Array.isArray(links) ? links : []) {
    const obj = link.object || {};
    const kind = classifyRemoteLink(link);
    const markers = parseSeedMarkers(obj.summary || '');
    const id = `remote-${link.id || obj.url}`;
    const node = {
      id, kind, title: obj.title || obj.url || 'Remote link', url: obj.url || null,
      status: obj.status?.resolved ? 'Resolved' : 'Open',
      updatedAt: obj.updated || null, source: 'remote-link',
      reviewers: markers.reviewers !== undefined ? Number(markers.reviewers) : null,
      decisionReviewedAt: markers['decision-reviewed'] || null, meta: {},
    };
    // Permission-aware Confluence enrichment: fetch as the viewing user.
    // A 403/404 turns the node restricted instead of leaking its title.
    const pageId = String(obj.url || '').match(/\/pages\/(\d+)/)?.[1];
    if (kind === 'confluence' && pageId && !markers['decision-reviewed']) {
      try {
        const res = await api.asUser().requestConfluence(
          route`/wiki/rest/api/content/${pageId}?expand=version,space`);
        if (res.ok) {
          const page = await res.json();
          node.title = page.title || node.title;
          node.updatedAt = page.version?.when || node.updatedAt;
          node.source = 'confluence-api';
        } else { node.restricted = true; }
      } catch { node.restricted = true; }
    }
    nodes.push(node);
    edges.push({ from: issueKey, to: id, relation: kind === 'confluence'
      ? 'decision basis' : kind === 'pull-request' ? 'implemented by' : 'linked',
      source: 'remote-link', updatedAt: node.updatedAt });
  }
  return { nodes, edges };
}

export async function computeBlastRadius(issueKey) {
  const issue = await jiraJson(`/rest/api/3/issue/${issueKey}?fields=${FIELDS}`);
  const root = issueNode(issue);
  const nodes = []; const edges = [];
  const linkedKeys = [];
  for (const link of issue.fields?.issuelinks || []) {
    const other = link.outwardIssue || link.inwardIssue;
    if (!other?.key) continue;
    linkedKeys.push(other.key);
    edges.push({ from: issueKey, to: other.key,
      relation: link.type?.outward || link.type?.name || 'relates to',
      source: 'issue-link', updatedAt: null });
  }
  for (const sub of issue.fields?.subtasks || []) {
    linkedKeys.push(sub.key);
    edges.push({ from: issueKey, to: sub.key, relation: 'has subtask', source: 'subtask' });
  }
  if (issue.fields?.parent?.key) {
    linkedKeys.push(issue.fields.parent.key);
    edges.push({ from: issueKey, to: issue.fields.parent.key, relation: 'child of', source: 'parent' });
  }
  // Fetch linked issues as the viewer: invisible ones become restricted
  // placeholders (existence only), never titles from the link stub.
  for (const key of [...new Set(linkedKeys)].slice(0, LIMITS.maxLinkedFetch)) {
    try {
      const linked = await jiraJson(`/rest/api/3/issue/${key}?fields=${FIELDS}`);
      nodes.push(issueNode(linked));
    } catch {
      nodes.push({ id: key, kind: 'issue', restricted: true, source: 'permission-check' });
    }
  }
  const remote = await remoteLinkNodes(issueKey);
  nodes.push(...remote.nodes); edges.push(...remote.edges);
  const graph = buildGraph(root, nodes, edges);
  return { graph, risk: scoreRisk(graph), demo: false, issueKey };
}

resolver.define('getBlastRadius', async ({ context, payload }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  if (!issueKey) return demoGraph();
  return computeBlastRadius(issueKey);
});
resolver.define('getDemo', async () => demoGraph());
resolver.define('runBenchmark', async () => ({ results: runBenchmark() }));

resolver.define('seedDemoData', async () => {
  // Idempotent: if seed issues already exist, report them instead of duplicating.
  const existing = await jiraJson(
    `/rest/api/3/search/jql?jql=${encodeURIComponent(`labels = ${SEED_LABEL}`)}&maxResults=20&fields=summary`);
  const found = existing.issues || [];
  if (found.length) {
    return { created: false, message: 'Seed data already exists.', issues: found.map((i) => i.key) };
  }
  const projects = await jiraJson('/rest/api/3/project/search?maxResults=1');
  const project = (projects.values || [])[0];
  if (!project) throw new Error('No Jira project found. Create any project first, then seed again.');
  // Resolve a creatable issue type for this project.
  const meta = await jiraJson(
    `/rest/api/3/issue/createmeta/${project.key}/issuetypes`);
  const types = meta.issueTypes || meta.values || [];
  const issueType = types.find((t) => /task/i.test(t.name)) || types[0];
  if (!issueType) throw new Error(`No creatable issue type in project ${project.key}.`);

  const keyByRef = {};
  for (const seed of SEED_ISSUES) {
    const created = await jiraJson('/rest/api/3/issue', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: {
        project: { key: project.key }, issuetype: { id: issueType.id },
        summary: seed.summary, labels: [SEED_LABEL],
        description: { type: 'doc', version: 1, content: [{ type: 'paragraph',
          content: [{ type: 'text', text: seed.description }] }] },
      } }),
    });
    keyByRef[seed.ref] = created.key;
  }
  const warnings = [];
  for (const link of SEED_LINKS) {
    try {
      await jiraJson('/rest/api/3/issueLink', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: { name: link.type },
          inwardIssue: { key: keyByRef[link.from] },
          outwardIssue: { key: keyByRef[link.to] } }),
      });
    } catch (e) { warnings.push(`link ${link.from}->${link.to}: ${e.message}`); }
  }
  for (const remote of SEED_REMOTE_LINKS) {
    try {
      await jiraJson(`/rest/api/3/issue/${keyByRef[remote.issue]}/remotelink`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ object: { url: remote.url, title: remote.title,
          summary: remote.summary } }),
      });
    } catch (e) { warnings.push(`remote link: ${e.message}`); }
  }
  return { created: true, project: project.key,
    issues: Object.values(keyByRef), rootIssue: keyByRef.root, warnings,
    message: `Seeded ${Object.keys(keyByRef).length} issues in ${project.key}. `
      + `Open ${keyByRef.root} and click BlastRadius.` };
});

export const handler = resolver.getDefinitions();

// Rovo bonus layer: same deterministic engine, conversational front door.
// Core panel works without Rovo; this action never invents evidence.
export async function rovoBlastRadius(payload) {
  const issueKey = payload?.issueKey;
  if (!issueKey) return { error: 'Provide a Jira issue key, e.g. DEMO-1.' };
  const { graph, risk } = await computeBlastRadius(issueKey);
  return {
    issueKey, score: risk.score, level: risk.level,
    connected: graph.nodes.length,
    people: graph.people,
    findings: risk.findings.map((f) => ({
      rule: f.rule, points: f.points, evidence: f.evidence,
      recommendation: f.recommendation,
    })),
    note: 'Restricted items are counted without titles. Score is deterministic; '
      + 'every point traces to a named rule.',
  };
}
