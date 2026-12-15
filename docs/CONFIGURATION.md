# BlastRadius — Configuration & Installation Instructions

For Codegeist 2026 judges. No paid services, no API keys, no card required.

## Install (judge path)

1. Open the **installation link** from the Devpost submission and install
   BlastRadius on your Jira Cloud site (site admin required, as with any Forge app).
2. Approve the requested scopes:
   - `read:jira-work` — read issues/links as the viewing user.
   - `write:jira-work` — used **only** when someone clicks "Seed demo data".
   - `read:confluence-content.summary`, `read:page:confluence` — check linked
     decision pages. Confluence is optional; Jira-only sites still work.
3. No further configuration. There are no settings, secrets, or external services.

## Try it in 2 minutes (empty site friendly)

1. In Jira, open **Apps → BlastRadius**.
2. Click **Seed demo data into my first project**.
   - Creates 5 issues labeled `blastradius-seed` in your first project, links
     them, and attaches synthetic Confluence/Bitbucket remote links.
   - Every title is prefixed `[BlastRadius demo]`; delete them anytime.
   - Clicking again is safe: it detects existing seed data and does nothing.
   - Prerequisite: at least one Jira project exists and you can create issues in it.
3. Open the seeded root issue **"[BlastRadius demo] Migrate checkout payments
   to new gateway"** and click **BlastRadius** in the issue view.
   Expect a High risk score with findings such as stale decision basis,
   unreviewed PR, open incident, and no rollback note — each with evidence + fix.
4. On **Apps → BlastRadius**, click **Run scale benchmark** to see
   500 / 2,000 / 10,000-node synthetic graphs scored end to end.
5. Optional (Rovo-enabled sites): ask the **BlastRadius** Rovo agent
   "Who does this change affect?" with an issue key.

## Use on real work

Open any issue with links and click **BlastRadius**. The panel reads, as you:
the issue, its issue links/subtasks/parent (max 25 linked fetches), and its
remote links. Confluence links are enriched with real page title + last-updated
date; pages you cannot view show as "Restricted item" with no title leaked.
Display caps at 120 nodes / 300 edges, closest-first, and reports truncation.

## Deploy from source (developers)

```bash
npm install -g @forge/cli
cd codegeist-blastradius
npm install
npm test              # pure-core tests, no Atlassian account needed
forge register        # first time: writes your app.id into manifest.yml
forge deploy
forge install         # select Jira site; optionally also Confluence
```

To share with judges, generate an installation link from the Forge developer
console / `forge install --help` flow for your deployed environment, and paste
it into the Devpost submission. (This step needs the developer's Atlassian
account; it cannot be done from source alone.)

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "No Jira project found" on seed | Create any project first, then seed again. |
| Panel shows demo data | You opened it outside an issue context; open a real issue. |
| Decision page shows "Restricted item" | Working as intended: your user cannot view that page. |
| No Confluence freshness | Site has no Confluence or page link has no page id; remote-link data still shown. |
| Seed issues unwanted | Search `labels = blastradius-seed` and bulk-delete. |
