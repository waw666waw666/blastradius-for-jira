# BlastRadius for Jira

**Before you change an issue, see what it touches — and which decision basis has gone stale.**

BlastRadius is an Atlassian Forge app for Codegeist 2026 (Software Teams category).
Open any Jira issue, click **BlastRadius**, and get a permission-aware map of the
change: linked issues, Confluence decision pages, Bitbucket pull requests,
incidents, and the people touched — scored by deterministic, explainable rules.
Every risk point traces to a named rule, an evidence item, and a concrete fix.
No paid LLM, no external service, no black-box score.

## Why

Changes break things outside the ticket: the ADR nobody re-read in 10 months,
the PR with zero reviewers, the open incident in the same code path, the one
person who owns everything. That context already lives in Jira + Confluence +
Bitbucket — BlastRadius assembles it at the moment of decision, inside the issue.

## What it does

- **Issue panel** (`jira:issuePanel`): blast-radius graph + risk score for the open issue.
- **Global page** (`jira:globalPage`, under Apps): one-click seed data for empty
  sites, a live synthetic demo preview, and a scale benchmark.
- **Rovo agent** (bonus layer): ask "Who does this change affect?" — the same
  deterministic engine answers through a Forge action. The core panel works
  with or without Rovo.
- **Permission-aware**: everything is fetched `asUser()`. Items you cannot see
  appear only as "Restricted item" — titles, URLs, and people are withheld.
- **Stale-decision detection**: linked Confluence pages are checked for
  last-reviewed/updated age while the issue is still active.
- **Explainable scoring**: 12 published rules (stale decision +25, open incident
  +20, unreviewed PR +18, no rollback note +15, …), per-rule caps, 0–100 total.

## Quick start (judges)

1. Install via the installation link in the Devpost submission.
2. Open **Apps → BlastRadius**. Click **Seed demo data** (creates 5 clearly
   labeled synthetic issues + links in your first project; safe to click twice).
3. Open the seeded root issue ("Migrate checkout payments…") and click
   **BlastRadius** in the issue view.
4. Back on the global page, run the **scale benchmark** (500 / 2,000 / 10,000
   synthetic nodes through the full graph + scoring pipeline).

Full steps: [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Architecture

```
manifest.yml            Forge modules: issue panel, global page, Rovo agent+action
src/index.js            Resolver: Jira/Confluence fetch (asUser), seed, benchmark, Rovo action
src/lib/graph.js        Pure graph build: classify, redact, BFS truncation, people counts
src/lib/risk.js         Pure deterministic scoring: 12 rules, evidence, recommendations
src/lib/seed.js         Seed plan + synthetic demo graph (same story)
src/lib/benchmark.js    Seeded synthetic graphs, reproducible scale numbers
src/frontend/           UI Kit panel + global page + shared risk view
test/core.test.js       node:test suite for the pure core (no Forge needed)
```

The core (`src/lib/`) has zero Forge imports, so it is unit-tested locally and
behaves identically in the panel, the Rovo action, and the benchmark.

## Local development

```bash
npm install
npm test            # core logic tests
npm run benchmark   # 500 / 2,000 / 10,000-node synthetic runs
forge register      # first time only: fills app.id in manifest.yml
forge deploy
forge install       # pick your Jira site
```

Requires Node 22+ and the Forge CLI (`npm install -g @forge/cli`).
No environment variables, no API keys, no external egress.

## Permissions (least privilege)

| Scope | Why |
|---|---|
| `read:jira-work` | Read the issue, links, remote links as the viewer |
| `write:jira-work` | Only for the explicit "Seed demo data" button |
| `read:confluence-content.summary`, `read:page:confluence` | Check linked decision pages' freshness as the viewer |

Confluence is optional (`compatibility.confluence.required: false`): without it,
decision pages still appear from remote links, just without freshness enrichment.

## Honest limits

- Bitbucket PR reviewer counts come from link metadata/markers; the app makes
  no external calls, so it does not query Bitbucket directly.
- Seed data is synthetic and labeled as such in every title; stale/review states
  are carried by transparent `BlastRadius-Seed:` markers because a fresh site's
  real timestamps would all be "today". Real Confluence dates always win.
- Panel display caps at 120 nodes / 300 edges, closest-first (BFS), and says so.
