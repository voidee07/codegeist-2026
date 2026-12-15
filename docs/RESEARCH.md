# Platform research (Dec 16, 2026)

Sources are from developer.atlassian.com and community threads. "(unverified)" means a claim was not confirmed.

## Must-know
- **Use a demo site, not the free dev site.** Free dev sites show no Rovo Chat and no agents. Set one up with:
  `forge site provision` → `forge install --demo-site --product jira -e development`
  You get one per developer, valid 90 days, with enterprise Jira, Confluence, JSM and Rovo. CLI 14.2.0 may print "FAILED" even when it worked; rerun.
  https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/
- **Judges use demo sites that have Rovo** (Atlassian staff, community forum). The install link is site-agnostic.
  https://community.developer.atlassian.com/t/codegeist-2026-will-judges-test-sites-have-rovo-enabled-and-is-the-forge-llm-module-available-on-them/103823
- **Rovo agent template:** `forge create --template rovo-agent-rovo` (CLI ≥ 10.8). To test: Chat → Browse Agents → **Enable**.

## Products and how they link
- **Jira:** work items, projects, epics, sprints, workflows, JQL.
- **Confluence:** spaces, pages, live docs, whiteboards.
- **JSM:** request types, queues, SLAs, knowledge base (Confluence), Assets (CMDB).
- **Bitbucket:** repos, PRs, pipelines, deployments. Jira keys in branch names surface in Jira's dev panel.
- **Teamwork Graph:** the cross-product graph that Rovo search, chat and agents run on.
- **Links between them:** work item ↔ PR/commit, work item ↔ page, request ↔ KB article, Assets ↔ request.

## Forge
- **Runtime:** `nodejs22.x` or `nodejs24.x`.
- **UI:** UI Kit (native, fast) or Custom UI (React in an iframe).
- **Storage:** `@forge/kvs`, Custom Entities, Forge SQL, Object Store.
- **Limits:**
  - Actions and web triggers have a 55 s max.
  - Async events can run up to 900 s.
  - 512 MB memory by default, 1 GB max.
  - 5 MB payload.
- **Pricing:** 200k GB-s/month free, so a hackathon app costs about $0.
- **Install link:**
  1. Deploy to production.
  2. In the developer console, open Distribution → Sharing.
  3. Copy the link. The installer must be a site admin.

  Regenerating the link breaks the old one. Submitting to Marketplace disables link sharing.

## Rovo modules
- **`rovo:agent`:**
  - Fields: `key`, `name` (max 30 characters), `prompt`, `conversationStarters`, `actions[]`, `skills[]`, `followUpPrompt`.
- **`action`** (top-level module):
  - Fields: `key`, `name`, `function` | `endpoint`, `actionVerb` (GET/CREATE/UPDATE/DELETE/TRIGGER), `description`, `inputs`.
  - CREATE shows a confirmation card.
  - Automation runs GET actions only.
  - Take `accountId` from context, never from inputs.
- **`rovo:skill`** (Preview):
  - Fields: `source.dir` containing a `SKILL.md`, and `dependencies.tools`.
- **`rovo:agentConnector`:**
  - Connects an external agent over A2A through a remote endpoint.
  - The agent can be assigned Jira work items and @mentioned.
  - 55 s timeout.
- **`rovo:mcp`** (Preview):
  - Exposes up to 50 actions as MCP tools at `https://mcp.atlassian.com/forge/<appId>`.
  - External access is off by default; an admin enables it per install.

## Teamwork Graph
- **Read:**
  - `api.asUser().requestTeamworkGraph(...)`, using curated or persisted queries only.
  - Scopes look like `read:graph:issue:jira`. **A missing scope returns empty results, not an error.**
  - Access gating is unclear (EAP vs Preview), so test early.
- **Write:**
  - `graph:connector` module with the `@forge/teamwork-graph` SDK.
  - An admin creates a connection.
  - Some data classes are prohibited (HR, health, …).

## Forge LLMs
- GA, Claude-only (`@forge/llm`).
- **No free tier. The developer pays, including for judges' usage.**
- Haiku 5.5 costs about $0.50 per 1M input tokens and $2.50 per 1M output tokens. Rovo's own AI costs the developer nothing.

## Bonus feasibility in 6 days
1. **Rovo agent:** easy, about a day.
2. **MCP:** nearly free once actions exist (`rovo:mcp` with `tools: [...]`). Document the admin toggle.
3. **Teamwork Graph:** risky because of gating and silent empty results. Spike it early and keep a fallback.
4. **Marketplace:** skip; it disables link sharing.

## Judge-proofing checklist
- Keep scopes minimal.
- Document the "Enable agent" step.
- Ship a "load demo data" action.
- Keep every action under 55 s.
- Cap LLM tokens if you use Forge LLMs.
