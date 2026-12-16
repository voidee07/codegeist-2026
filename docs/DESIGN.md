# Change Ripple: design and tech stack

> Track: **Apps for Specialized Industries** (manufacturing) · Target bonus: **Best Rovo Agent**
> One-liner: *When an engineering change is approved in Jira, Change Ripple finds every Confluence SOP and work instruction it makes stale, shows exactly which sections, and keeps the change from closing until the floor documents match.*

## 1. Why Change Ripple over Plant Memory
| | Change Ripple | Plant Memory |
|---|---|---|
| Atlassian products it needs | **Jira + Confluence**, which every manufacturing customer already has (Audi, Schaeffler, Rockwell, Mercedes run engineering on Jira and document in Confluence) | JSM + Assets on the plant floor, where adoption is early (no formal case study found) |
| Buyer | Engineering / quality / document-control teams, the people who already live in Atlassian | Maintenance teams, who often run a separate maintenance-management system (Maximo, SAP PM) |
| Competition | None found on the Marketplace | Clearlane, Qity (CAPA forms); FleetOps-style incident apps won in 2025 |
| Demo clarity | One approved change → 3 stale SOPs highlighted → tasks created → the change is blocked until fixed | Needs months of fake history to show recurrence |
| 6-day risk | Lower: text and links, no Assets schema | Higher: Assets setup, large seed history |

## 2. Users and the core story
- **Persona A (Process / manufacturing engineer):** raises and owns the engineering change (ECO).
- **Persona B (Document owner):** a line supervisor or quality engineer who owns the SOPs.
- **Persona C (Quality manager / auditor):** needs proof that every affected document was updated before the change went live.

**Demo story**
1. ECO-12, "Increase M8 flange bolt torque on Line 2 from 12 Nm to 14 Nm (part FL-208)", moves to *Approved*.
2. Change Ripple scans the plant SOP space and finds 3 affected pages:
   - **SOP-017**, step 4: "torque to 12 Nm" (stale)
   - **WI-Line2-Assembly**, table row FL-208 (stale)
   - **PM checklist**: mentions FL-208 only in a parts list (not stale)
3. On the ECO, the panel shows each stale section: the current text, the suggested new text, why it's stale, and a confidence score.
4. One click creates a revision task for each page owner, linked to the ECO. Each stale page shows a banner: "Possibly outdated by ECO-12".
5. Trying to move ECO-12 to *Implemented* is **blocked** while revision tasks are open.
6. The owner edits SOP-017. Change Ripple re-checks the page, closes the task, and removes the banner.
7. In Rovo chat: "Which documents are still blocking ECO-12?" / "What changed on Line 2 this month and what did it touch?"

## 3. Architecture
```
Jira: ECO moved to "Approved"  ──trigger──▶ enqueue analysis (async queue, ≤900 s)
                                                │
             ┌──────────────────────────────────┘
             ▼
 [1] Extract change facts      deterministic parser + LLM fallback
     {identifiers: [FL-208, Line 2], params: [{name: torque, from: 12 Nm, to: 14 Nm}]}
 [2] Retrieve candidates       Confluence CQL search per identifier (space-scoped)
 [3] Section split             page body → sections by heading / table row
 [4] Judge staleness           rules (old value present near identifier) → LLM verify + suggest rewrite
 [5] Persist result            Forge storage, keyed by ECO
             │
   ┌─────────┼───────────────┬────────────────────┬───────────────────────┐
   ▼         ▼               ▼                    ▼                       ▼
 Jira      Rovo agent      Confluence banner     Revision tasks          Workflow validator
 issue     (chat + actions) on stale pages        (linked Jira items)     blocks ECO → Implemented
 panel
             ▲
 Confluence page updated ──trigger──▶ re-judge that page → auto-close the task, clear the banner
```

## 4. Key design decisions
| # | Decision | Choice | Why |
|---|---|---|---|
| D1 | Detection approach | **Deterministic first, LLM second.** Rules find candidates and old values; the LLM only verifies ambiguous sections and writes the suggested rewrite. | Judges reward a "genuine, non-trivial" implementation. Rules are fast, free and explainable, and the LLM adds judgment. It also still works if the LLM fails. |
| D2 | Where the AI runs | **Default: rules-only background analysis plus the Rovo agent for chat** (Atlassian's model: no key, $0). Forge LLM (Claude Haiku, token cap) is an **optional** upgrade behind a flag, for ambiguous sections and free-text ECOs. | No paid key is needed to build, demo or judge. Parameter changes (12 Nm → 14 Nm) can be found and rewritten by code. Forge LLM needs no key either, but Atlassian bills the developer per use, so add it only if billing setup is easy. |
| D3 | How the ECO is modelled | A Jira work item in project `ECO`. Facts come from a **structured table in the description** (Affected items / Parameter / From / To), with the LLM reading free text as a fallback. | No custom-field admin setup needed on judges' sites, and the seed data creates it. A Forge custom field is a stretch goal. |
| D4 | Section granularity | A heading-delimited section **or** a table row | SOPs are step lists and tables. Pointing to the exact section is what makes this better than plain search. |
| D5 | Confluence body format | v2 API with `body-format=atlas_doc_format` (ADF JSON), walked to get headings, paragraphs, list items and table rows | Structured and reliable to parse; no HTML scraping. |
| D6 | Long-running work | Jira trigger → **async event queue** consumer (up to 900 s); actions and the UI read cached results | Rovo actions and UI calls have a 55 s limit, and analysing several pages with LLM calls can exceed it. |
| D7 | Storage | Forge **KVS** for the analysis result per ECO, plus a page→ECO index for banners and re-checks | Data stays on Atlassian, with no outside database or data leaving the platform. |
| D8 | Enforcing the gate | `jira:workflowValidator` blocks *Implemented* if revision tasks are open. Fallback: a readiness status in the panel and the agent. | A real control, which makes it more than an advisory tool. The judge has to add the validator to the workflow (documented, plus a one-click setup if time allows). |
| D9 | Who owns a revision task | The page owner, else the last editor, else the ECO reporter | Accountability shows up automatically. |
| D10 | Demo data | A **"Load demo plant"** action and panel button: creates the ECO project items, a Confluence space with about 8 SOP/WI pages, and a sample change | Judges start with an empty site, so they need data to try it on. |
| D11 | Bonus strategy | Aim for Rovo Agent. Adding `rovo:mcp` over the same actions is about 1 hour and counts as a stretch goal. | Only one bonus can be won, and Rovo has the strongest history (both 2025 Specialized winners won it). |
| D12 | Data leaving the platform | **None.** No outside servers; Forge LLM is Atlassian-hosted. | Simpler install and permission approval for judges, and an easy security story for manufacturers. |

### Accuracy, review and scope (added Dec 16)
| # | Decision | Choice |
|---|---|---|
| D13 | What gets flagged | A section or table row is a candidate only if the **changed equipment tag** (or one of its aliases), the **parameter**, and the **old value** appear in the same unit: the same sentence, list item or table row. The same parameter on *other* equipment is not flagged. Sections that already contain the new value are marked **Up to date**. |
| D14 | Result buckets | **Stale** (all three signals in the same unit) · **Needs review** (signals split across a section, or the entity only implied, e.g. "all Line 2 valves") · **Mention only** (tag present, parameter absent; hidden by default) |
| D15 | Human review | Each finding can be **Include** or **Skip** (reason: different equipment / not applicable / handled elsewhere / other). Skips are saved and not re-flagged on re-run, and they're part of the audit trail. **+ Add document** covers anything missed. The gate counts only included items. |
| D16 | Applying edits | The owner clicks **Apply suggested edit**, which writes a new Confluence page version, or edits by hand. Nothing is changed in controlled documents without an owner's action. |
| D17 | Scope expansion | The ECO defines scope; the app never widens it on its own. It **suggests related equipment**: siblings that share the old value in the same table, line or system (e.g. V-203 and V-204 also at 40%). The engineer can tick them, which adds them to the ECO's change table and re-runs the analysis. |
| D18 | Score | An explainable **evidence score** from fixed weights, not a probability. Entity in the same unit +0.40 (title/heading only +0.20, alias or group +0.15) · parameter name or synonym +0.25 · old value with unit +0.30 · same sentence/row bonus +0.05. Buckets: Stale ≥ 0.80, Needs review 0.50–0.79, otherwise Mention only. The UI shows the bucket plus **evidence chips** ("FL-208 ✓", "torque ✓", "12 Nm ✓"), not a raw percentage. |

### Matching layers (added Dec 16)
| # | Decision | Choice |
|---|---|---|
| D19 | Tag forms | Case, spacing and dashes are normalised (FL-208 = fl-208 = FL 208 = FL208). Look-alike tags (FL-208A, FL-2080) never match. |
| D20 | Tag aliases | Read from any **equipment register** table with a Tag column and an "Also known as / Alias" column ("Flange 208" for FL-208). An alias counts as the exact tag (+0.40) and its evidence chip says "by register alias". Pages that only use the alias are found by one extra search per alias. No register, no aliases: nothing is guessed. |
| D21 | Units | Old and new values match across **N·m ↔ ft·lb, bar ↔ psi, °C ↔ °F** within 2 %, so "8.85 ft-lb" matches 12 Nm. The suggested rewrite stays in the document's unit (8.85 ft-lb → 10.33 ft-lb). |
| D22 | Ranges and history | A range containing or bounded by the old value ("10–14 Nm", "55–60 °C"), or a line stating both old and new values ("raised from 55 to 60 °C"), goes to **Needs review**, never Stale. |
| D23 | Optional AI check | Forge LLM (`claude-haiku-5-5`) gives a second opinion on **Needs review findings only**: "does this section state <entity> <parameter>, and is it the old value?", returning yes/no, a reason and a suggested rewrite. **Off by default** (`CHANGE_RIPPLE_LLM=on` to enable). At most 10 findings per analysis, 600 characters per section and 200 output tokens per answer. It is shown as advice and **never changes a bucket**; Stale, Mention and Up-to-date are never sent. If it fails, the rules result stands. Rules-only remains the default and the demo path. |

### Roadmap only (decided Dec 16: not built for the hackathon)
- **Teamwork Graph**: linking ECOs, documents and equipment as graph objects.
- **Semantic / embedding search** for documents that describe a setting without the tag or the number.
- **Learning from skips**: using past Skip reasons to pre-sort new findings.
- **Single source of truth for values**: storing setpoints once and rendering them into SOPs, so documents cannot drift.
- **Attachments and OCR** (PDF, Word, scanned SOPs): a separate documented limitation, see §9.

## 5. Tech stack
- **Platform:** Atlassian Forge, runtime `nodejs22.x`
- **Language:** TypeScript
- **UI:** **UI Kit** (`@forge/react`). It renders natively and is fast to build. Custom UI (React in an iframe) is used only if the before/after diff view needs it.
- **Forge packages:**
  - `@forge/api` (`requestJira`, `requestConfluence`)
  - `@forge/events` (async queue)
  - `@forge/kvs`
  - `@forge/llm`
  - `@forge/resolver`
  - `@forge/bridge`
- **Products:** Jira + Confluence. The install link covers both.
- **Tests:** Vitest for the pure logic (fact extraction, section splitting, staleness rules) using example SOP data
- **Tooling:** Forge CLI, ESLint + Prettier, GitHub (private repo)

### Manifest modules (planned)
| Module | Purpose |
|---|---|
| `jira:issuePanel` | "Change Ripple" panel on the ECO: impacted docs, stale sections, suggested edits, task status, readiness |
| `rovo:agent` | **Change Ripple agent** with conversation starters |
| `action` × 5 | `analyze-change-impact` (GET), `get-stale-sections` (GET), `create-revision-tasks` (CREATE), `check-release-readiness` (GET), `load-demo-plant` (CREATE) |
| `trigger` | `avi:jira:updated:issue` (ECO approved), `avi:confluence:updated:page` (re-check) |
| `consumer` + queue | Async impact analysis |
| `jira:workflowValidator` | Block *Implemented* while revision tasks are open |
| `confluence:contentBylineItem` | "Possibly outdated by ECO-12" banner on stale pages |
| `llm` | Claude Haiku for verification and rewrite suggestions |

### Scopes (keep minimal)
`read:jira-work`, `write:jira-work`, `read:confluence-content.all`, `search:confluence`, `write:confluence-content` (for seeding only), `read:confluence-space.summary`, `storage:app`. Granular scope names will be confirmed against the docs during scaffolding.

## 6. Repo layout (planned)
```
manifest.yml
src/
  index.ts                 # function exports
  resolvers/               # UI ↔ backend
  actions/                 # Rovo action handlers
  triggers/                # Jira/Confluence event handlers, queue consumer
  core/
    extractFacts.ts        # ECO → identifiers + param changes
    sections.ts            # ADF → sections/table rows
    staleness.ts           # rules + LLM verification
    llm.ts                 # Forge LLM wrapper with token cap + rules-only fallback
  atlassian/               # thin Jira/Confluence API clients
  seed/                    # demo plant data
  frontend/                # UI Kit: issue panel, byline
tests/
docs/
```

## 7. Schedule (deadline Dec 22, 12:00 PM PT = Dec 23, 1:30 AM IST)
| Day | Goal |
|---|---|
| Dec 16–17 | Install the CLI, provision a demo site with Rovo, scaffold from the `rovo-agent-rovo` template, write the seed data, and get hello-world deployed |
| Dec 18 | Fact extraction, Confluence search, section splitting and staleness rules (unit-tested); the panel shows results |
| Dec 19 | LLM verification and rewrites, revision tasks, the Rovo actions, and the async queue |
| Dec 20 | Confluence banner, page-updated re-check, workflow validator |
| Dec 21 | UI polish, testing the install link on a clean site, README and judge instructions |
| Dec 22 | Record the video, write up the submission, **submit by evening IST** |

## 8. Risks
| Risk | Mitigation |
|---|---|
| Rovo is missing on the free dev site | Use `forge site provision` for a demo site |
| Forge LLM fails or costs too much | Rules-only mode, a token cap, Haiku only |
| The workflow validator needs manual setup by the judge | Document it in the README and video; the panel's readiness check still works without it |
| Section matching is too noisy | Scope searches to the SOP space, match identifier and old value close together, show confidence |
| The install link breaks | Deploy to production, test on a second clean site on Dec 21, and don't regenerate the link after submitting |

## 9. Scaling plan (added Dec 16)

Problem: the first version listed every page in the SOP space and fetched them one by one, capped at 40. On a real SOP library it either runs past the 55 s action limit or quietly misses pages.

| Step | What | Status |
|---|---|---|
| 1 | **Targeted candidate search** (`src/core/candidates.js`): one CQL query per changed tag (`"FL-208"` OR `FL208`), plus one per group ("Line 2" + old number + parameter synonym, limited to plant spaces). Full space listing is kept only for small spaces (≤ 50 pages) to cover search-index lag right after seeding. | Done |
| 2 | **Parallel fetch**: pages fetched 8 at a time, well under the egress rate limits. | Done |
| 3 | **Async analysis**: a Jira trigger on ECO update/approval pushes `{ecoKey}` to a `@forge/events` queue. The consumer (timeout up to 900 s) analyses the change in batches of about 50 pages and stores `analysis:<KEY>` with status and progress. The Rovo action and the panel read the stored result; if it's missing or stale they return "in progress" and enqueue a job. | Next |
| 4 | **Tag index**: a Confluence page created/updated trigger splits the page and stores tag → `[{pageId, version, unitId}]` in custom entities. A one-time backfill job walks existing spaces in batches. At change time, lookup is one index query plus re-fetching only those pages. Parsed units are cached by pageId + version. | Planned |
| 5 | **Measured latency**: the `[analyze]` log line records `queries`, `searched`, `candidates`, `scanned`, `truncated` and `ms`, so the write-up can quote real numbers. When the cap is hit, the action output carries a warning instead of silently dropping pages. | Done |

### Known limitation: attachments and scanned documents

Only Confluence page bodies are read. PDF and Word attachments, and scanned or OCR-only SOPs, are not analysed. This is a roadmap item, not part of the hackathon build. A possible small step: when a candidate page has attachments whose name or extracted text matches the tag, report "attachment may mention FL-208, review manually".
