# Change Ripple: capabilities, user journey and architecture

This document describes what is built and deployed (v4.4.0, `development`). Design rationale and decisions are in [DESIGN.md](DESIGN.md).

---

## 1. What Change Ripple can do

### Rovo agent "Change Ripple" (4 actions)

| You say | Action | What happens | Confirmation |
|---|---|---|---|
| "What does ECO-1 make stale?" (or ask on the ECO itself) | `analyze-change-impact` (GET) | Finds every Confluence section that still states the old value for the changed equipment. For each one it gives the page and step or row, the current text, a suggested rewrite and evidence. It also lists mention-only pages and related equipment that shares the old value. | None (read-only) |
| "Yes, add FL-305 to the change" | `add-equipment-to-change` (UPDATE) | Copies the related row of the ECO's change table with the new tag (same parameter, from, to, line). Then the change can be re-analysed. Never done unless you ask. | Rovo confirmation card |
| "Create the revision tasks" | `create-revision-tasks` (CREATE) | Re-analyses, then creates **one Jira task per page to update**, assigned to the page owner and linked to the change. Pages that already have a task are skipped. | Rovo confirmation card |
| "Load the assembly-line demo plant" / "…pharma demo" / "Refresh the assembly demo plant" | `load-demo-plant` (CREATE) | Creates a demo Confluence space of SOPs and a Jira project `ECO` with example changes. Refresh brings existing demo pages up to the latest content. | Rovo confirmation card |

The agent never edits Confluence documents and never widens a change by itself. It only offers what these actions can do.

### Jira: Change Ripple panel (on the ECO work item)
- A card per affected page: status, each step or row, current text, suggested text and evidence chips.
- **Include / Skip** per finding. Skip requires a reason: different equipment, not applicable, handled elsewhere, or other.
- A **readiness banner** listing undecided findings, pages without a task, and open tasks.
- **Create revision tasks** and **Re-analyse** buttons.
- **Related equipment** with the same old value, shown as a suggestion only.

### Jira: release gate (workflow validator)
Added by an admin to the release transition (e.g. → *Implemented* / *Done*). It blocks the transition while:
- the change has never been analysed,
- the change table was edited after the last analysis,
- any finding is undecided,
- any affected page has no revision task, or
- any revision task is still open.

It names the open tasks in the error message.

### Confluence: byline badge (on every page)
- **"Outdated by ECO-1"**, **"Check for ECO-2"** or **"Up to date with changes"**, under the page title.
- Clicking it shows the sections and suggested text.
- It re-checks the **current** page version each time, so it clears as soon as the owner fixes the value.

### Automatic behaviour
- Editing an ECO's description or summary drops its cached analysis and holds the release gate until someone re-analyses.
- Every action logs one line with counts and timings (`forge logs`).

---

## 2. User journey

**People:**
- **Priya**, manufacturing engineer, owns ECOs.
- **Marco**, document owner of the Line 2 SOPs.
- **Quality**, who releases changes.

```
 Priya (Jira / Rovo)                 Marco (Jira / Confluence)            Quality (Jira)
 ───────────────────                 ─────────────────────────            ──────────────
 1. Raises ECO-1:
    FL-208 torque 12 → 14 Nm
    (change table in description)
 2. Asks Change Ripple:
    "What does ECO-1 make stale?"
    → 3 stale pages, 2 to review,
      FL-305 shares 12 Nm
 3. "No, FL-305 stays at 12"
    (or "Yes, add FL-305")
 4. Opens the panel on ECO-1:
    Include the stale steps,
    Skip the validation record
    ("not applicable")
 5. Create revision tasks ─────────▶ 6. Gets "Update SOP-017 for ECO-1"
                                        with the exact step and the
                                        suggested text
                                     7. Opens SOP-017: badge says
                                        "Outdated by ECO-1"
                                     8. Edits 12 → 14 Nm; the badge
                                        now says "Up to date"
                                     9. Closes the task
                                                                          10. Moves ECO-1 to Implemented
                                                                              → gate checks every task is
                                                                              done → allowed
                                                                              (blocked with task keys if not)
```

**Where each step happens:**

| Step | Product | Change Ripple surface |
|---|---|---|
| 1 | Jira | — (a normal work item with a change table) |
| 2–3 | Rovo chat | Agent: `analyze-change-impact`, `add-equipment-to-change` |
| 4–5 | Jira work item | Panel: Include/Skip, Create revision tasks (or the agent action) |
| 6, 9 | Jira | Ordinary tasks, linked to ECO-1 |
| 7–8 | Confluence | Byline badge + popup |
| 10 | Jira workflow | Release gate validator |

---

## 3. How it works under the hood

### 3.1 The analysis engine (`src/core`, pure JavaScript, unit-tested)

```
ECO description ──▶ facts ──▶ candidate pages ──▶ units ──▶ score ──▶ buckets + suggestions
```

1. **Facts** (`facts.js`)
   - Reads the first table in the ECO description with Item / Parameter / From / To columns (and optionally Line or Area).
   - Each row becomes a fact: `{entity: 'FL-208', parameter: 'torque', from: 12 Nm, to: 14 Nm, groups: ['Line 2']}`.
   - Falls back to the summary ("FL-208 torque 12 → 14 Nm").
   - Parameters are normalised through synonyms (torque, tighten, tightening…). Units are normalised too: Nm, ft·lb, %, bar, psi, °C, °F, kN, rpm…
2. **Candidate pages** (`candidates.js`, `actions/analyze.js`)
   - Confluence CQL searches: one per tag (`"FL-208"` or `FL208`), and one per line (`"Line 2"` + old number + parameter word) limited to the plant spaces.
   - Small plant spaces (≤ 50 pages) are also listed in full, to cover search-index lag.
   - Pages are fetched 8 at a time, up to 40.
3. **Aliases** (`aliases.js`)
   - Any fetched table with a Tag column and an "Also known as" column becomes an alias map ("Flange 208" → FL-208).
   - One more search runs per alias.
4. **Units of text** (`sections.js`)
   - Each page's ADF is split into steps, bullets, paragraphs and table rows.
   - Each unit keeps its heading, table header and a label ("Procedure · Step 4", "Table 1, row FL-208").
5. **Scoring** (`staleness.js`, `units.js`): every unit is scored against every fact.

   | Evidence | Weight |
   |---|---|
   | Tag (any spelling) or register alias in the unit | +0.40 |
   | Tag only in the page title or heading | +0.20 |
   | Line or area mention ("all Line 2 flanges") | +0.15 |
   | Parameter word or synonym | +0.25 |
   | Old value with its unit (or converted: 12 Nm = 8.85 ft·lb ±2 %, 60 °C = 140 °F, bar/psi) | +0.30 |
   | All three in the same unit | +0.05 |

   The score sets the bucket:
   - **Stale:** ≥ 0.80.
   - **Needs review:** 0.50–0.79, or the old value only as a range bound or inside a range ("10–14 Nm"), or old and new side by side ("raised from 55 to 60 °C").
   - **Up to date:** the new value is present and the old one isn't.
   - **Mention:** the tag without the value.

   The same parameter and old value on **other equipment** (FL-305, TP-02) is recorded as *related equipment* and never flagged.
6. **Suggested rewrite**
   - Replaces the old number with the new one and keeps the wording.
   - If the old value was written in another unit, it rewrites in that unit (8.85 → 10.33 ft-lb).
7. **Optional AI check** (`llmCheck.js`)
   - Off by default (`CHANGE_RIPPLE_LLM=on`).
   - Sends only *Needs review* sections to Forge LLM (Haiku), capped at 10 sections × 200 tokens.
   - Its answer is shown as advice and never changes a bucket.

### 3.2 Review model (`core/review.js`, `core/gate.js`)
- Each finding gets a stable id: `pageId:unitId:entity:parameter`.
- Stale findings default to **Include**. Needs-review findings wait for a decision.
- **Readiness** counts undecided findings, pages with included findings but no task, and open tasks.
- The **gate decision** is a pure function of the readiness snapshot plus live task statuses.

### 3.3 Storage and data flow

| Data | Where | Written by | Read by |
|---|---|---|---|
| `analysis:<ECO>`: facts, pages, findings | Forge KVS (Jira) | analysis (agent, panel) | panel, task creation |
| `decisions:<ECO>`: Include/Skip + reason + who + when | Forge KVS (Jira) | panel | panel, readiness |
| `tasks:<ECO>`: page → task key | Forge KVS (Jira) | task creation | panel, readiness |
| `readiness:<ECO>`: gate snapshot | Forge KVS (Jira) | analysis, decisions, tasks; trigger marks it outdated | release gate |
| `change-ripple-ecos-7f3c` content property: ECO facts | Confluence page | analysis (stale/review pages) | byline badge |

Forge storage is not shared between Jira and Confluence. So the Jira side writes the change facts onto each affected page as a content property, and the Confluence badge re-runs the same engine on the current page against those facts.

### 3.4 Permissions and security
- Every Jira and Confluence call from the agent, panel and badge runs **as the signed-in user** (`asUser`), so results only include pages that user can open.
- The release gate runs with no user session. It reads only the KVS snapshot and task statuses **as the app**, and it **fails closed** on error.
- The issue key in the panel comes from Jira's context, not from the browser.
- Skip reasons are validated against a fixed list. CQL input is stripped of quotes.
- No external servers or egress: everything runs on Atlassian (Runs on Atlassian eligible).
- Scopes: `read/write:jira-work`, `manage:jira-configuration` (demo project creation), `search:confluence`, `read/write:space:confluence`, `read/write:page:confluence`, `storage:app`.

---

## 4. Architecture

```
                        ┌──────────────────────── Atlassian Cloud site ────────────────────────┐
                        │                                                                      │
  Rovo chat ───────────▶│ rovo:agent  ──▶ action functions                                     │
                        │                  analyzeChangeImpact · createTasksFn                 │
                        │                  addEquipmentToChange · loadDemoPlant                │
  Jira work item ──────▶│ jira:issuePanel (UI Kit) ──▶ panel-resolver                          │
                        │                                     │                                │
  Jira workflow ───────▶│ jira:workflowValidator ──▶ releaseGateFn ──▶ KVS readiness           │
                        │                                              + task status (asApp)   │
  Jira edit event ─────▶│ trigger avi:jira:updated:issue ──▶ changeEditedFn ──▶ mark outdated  │
                        │                                     │                                │
                        │           ┌─────────────────────────▼───────────────┐                │
                        │           │ review service (src/review/service.js)  │                │
                        │           │  loadAnalysis · createRevisionTasks     │                │
                        │           │  saveReadiness · markOutdated · markPages│               │
                        │           └───────┬───────────────┬─────────────────┘                │
                        │                   │               │                                  │
                        │      analysis engine (src/core)   Forge KVS (Jira installation)      │
                        │      facts · candidates · aliases                                    │
                        │      sections · staleness · units · llmCheck (flag)                  │
                        │                   │                                                  │
                        │      Jira REST v3 (asUser)  Confluence REST v2 + CQL (asUser)        │
                        │                                     │                                │
                        │                         content property on affected pages           │
                        │                                     │                                │
  Confluence page ─────▶│ confluence:contentBylineItem ──▶ bylinePropsFn / byline-resolver     │
                        │   (badge title + popup)          re-runs the engine on the page      │
                        └──────────────────────────────────────────────────────────────────────┘
```

### Modules (manifest.yml)

| Module | Key | Handler |
|---|---|---|
| `rovo:agent` | change-ripple-agent | prompt + 4 actions |
| `action` | analyze-change-impact | `actions/analyzeAction.js` |
| `action` | add-equipment-to-change | `actions/addEquipment.js` |
| `action` | create-revision-tasks | `actions/tasks.js` |
| `action` | load-demo-plant | `actions/seed.js` |
| `jira:issuePanel` | change-ripple-panel | `frontend/panel.jsx` + `panel/resolver.js` |
| `jira:workflowValidator` | change-ripple-release-gate | `gate/validator.js` |
| `trigger` | change-edited-trigger | `triggers/ecoUpdated.js` |
| `confluence:contentBylineItem` | change-ripple-byline | `frontend/byline.jsx` + `byline/resolver.js` |
| `llm` | review-check-llm | `atlassian/llm.js` (flag, off) |

### Source layout

```
src/
  index.js              function entry points
  actions/              Rovo action handlers + analyzeChange (fetch + engine)
  panel/ byline/ gate/ triggers/   module backends
  review/service.js     shared: cached analysis, tasks, readiness, page markers
  core/                 pure engine and models (no Forge imports)
  atlassian/            REST client (asUser / asApp), Forge LLM adapter
  frontend/             UI Kit: panel.jsx, byline.jsx
  seed/                 demo profiles: assembly (plant.js), pharma (pharma.js)
tests/                  86 vitest unit tests (engine, matching, profiles, review, gate, ECO table, AI check, entry point)
```

### Limits
- Each analysis runs within one request (25 s in the panel, 55 s for agent actions) and checks up to 40 candidate pages. The cap is reported when it is hit.
- Only Confluence page bodies are read. Attachments and scans are not.
- Background analysis and a tag index for large libraries are on the roadmap (DESIGN.md §9).
