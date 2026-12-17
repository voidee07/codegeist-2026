# Testing Change Ripple

## 1. Automated (run on every change)

```
npm test
```

127 tests in 13 files:

| Suite | What it proves |
|---|---|
| `e2e.test.js` (22 steps) | The **real app code** (agent actions, panel, release gate, trigger, Confluence badge) against an in-memory Jira + Confluence that behaves like the REST APIs: 404s, version conflicts, assignee rejection, content properties, CQL search. It follows the full user journey below. |
| `industries` (19 cases) | How other sectors write documents: oil and gas relief valves (bar/psi, squashed and 5-digit ISA tags), food pasteuriser (°C/°F, heading context), aerospace in-lb torque with tolerances and "between" ranges, chemical instrument lists with a separate unit column, automotive weld current with decimal commas, pharma autoclave hold time, and records that must *not* be flagged (change logs, bolt sizes, dates). |
| `engine`, `matching`, `profiles` | Detection: tags, aliases, units, ranges, look-alike tags, sibling equipment, both demo plants |
| `review`, `gate`, `ecoTable`, `candidates`, `llmCheck`, `byline` | Decisions and readiness, gate rules, change-table edits, search queries, the optional AI check, badge titles |
| `bundle` | Every function named in the manifest loads (this catches the startup-crash class of bug) |

The end-to-end steps:

1. Seeding is idempotent.
2. The gate blocks a change that was never analysed.
3. Stale steps and rows are found, including alias and ft-lb pages, and related equipment is suggested.
4. The badge appears only on affected pages.
5. The gate blocks undecided findings.
6. A skip without a valid reason is rejected.
7. Skipping all findings on a page clears its badge.
8. Undoing a skip restores the badge.
9. The page owner dismisses from Confluence, and Jira imports it.
10. The owner's undo works.
11. An engineer decision made later beats the owner's skip.
12. Tasks are created once, assigned and linked.
13. The gate names the open tasks.
14. Fixing a page clears its badge live.
15. A page skipped after its task was created no longer holds the release.
16. Editing the change table holds the gate; a status change doesn't.
17. Adding FL-305 widens the analysis and stops suggesting it.
18. Refresh restores edited demo pages.
19. Tasks are created unassigned when the owner can't be assigned.
20. Missing input gets a helpful answer.
21. The pharma plant loads separately, and the two-parameter change is analysed.
22. The °F card is flagged.

## Reading the timings

Every analysis logs one line per phase (milliseconds):

```
[review-analyze] eco=ECO-1 candidates=11 scanned=11 pages=7 ms_issue=180 ms_search=420 ms_list=260 ms_fetch=910 ms_score=3.1 ms_aliasSearch=300 ms_aliasFetch=150 ms_cache=40 ms_markers=620 ms_readiness=90 ms=2980
[badge] page=12345 ecos=ECO-1:stale ms_marker=150 ms_page=210 ms_score=0.4
```

| Field | Phase |
|---|---|
| `ms_issue` | Read the change from Jira |
| `ms_search` | Targeted Confluence searches (tag spellings, group) |
| `ms_list` | List small plant spaces in full |
| `ms_fetch` | Fetch candidate pages, 8 at a time |
| `ms_score` | Matching and scoring (CPU only; expect a few ms) |
| `ms_aliasSearch` / `ms_aliasFetch` | Extra search for register aliases |
| `ms_llm` | Optional AI check (off by default) |
| `ms_cache`, `ms_markers`, `ms_readiness` | Save the result, write page markers, update the release snapshot |

The example numbers above are illustrative. Read the real ones from `forge logs`.

## 2. Manual test on the demo site (about 20 minutes)

Site: https://one-atlas-ffuo.atlassian.net. Keep a terminal open:

```
forge logs -e development --since 15m
```

| # | Do | Expect | Log line |
|---|---|---|---|
| 1 | Rovo → Change Ripple: *"Refresh the assembly demo plant"* | Confirmation card, then a list of refreshed pages (the register gets its "Also known as" column) | `[load-demo-plant] … refreshed=…` |
| 2 | *"What does ECO-1 make stale?"* | SOP-017 step 4, the WI FL-208 row, the handover note ("Flange 208") and the ft-lb tool card are stale. SOP-022 needs review. FL-305 and FL-208A are suggested. | `[review-analyze]`, `[page-marker]` |
| 3 | Reply *"No, only FL-208"* | Nothing changes | — |
| 4 | Open **SOP-017** in Confluence | The byline under the title says **Outdated by ECO-1**. Clicking it shows step 4 and the suggested text. | — |
| 5 | Open **ECO-1** in Jira → app icon → **Change Ripple** panel | The banner says not ready (1 finding needs a decision) | `[review-analyze]` or none (cached) |
| 6 | On SOP-022, click **Skip** → "Not applicable" | Lozenge "Skipped"; the SOP-022 badge changes to **No changes needed** (reload the page) | `[panel-decision]`, `[reconcile]` |
| 7 | In Confluence on the **Torque wrench card**, badge → **Not needed for this page** → "Different equipment" | Badge **No changes needed** | `[owner-skip]` |
| 8 | Reload the ECO-1 panel | The tool card shows **Skipped by page owner: Different equipment** | `[reconcile] ownerSkips=1` |
| 9 | Click **Create revision tasks** (or ask the agent) | 3 tasks (SOP-017, WI, handover), assigned to the page owner and linked to ECO-1 | `[revision-tasks] created=…` |
| 10 | In SOP-017 change "12 Nm" to "14 Nm" and publish | Badge **Up to date with changes** | — |
| 11 | *Optional gate:* add the **Change Ripple release gate** validator to the ECO workflow's transition to Done, then try to move ECO-1 to Done | Blocked: "revision task(s) still open: ECO-…" | `[release-gate] allowed=false` |
| 12 | Close the tasks **without editing the pages**, then move ECO-1 again | Blocked: "ECO-4 is closed, but “WI-Line2 …” still says: …" (the panel shows the same) | `[release-gate] allowed=false unfixed=ECO-4` |
| 12b | Update the pages to the new value, then move ECO-1 again | Allowed | `[release-gate] allowed=true verified=3` |
| 13 | Edit ECO-1's description (any change), then try Done again | Blocked: "edited after the last analysis". Re-analyse in the panel, and it's allowed again. | `[change-edited]` |
| 14 | Agent: *"Yes, add FL-305 to ECO-1"* | Confirmation card; the change table gains an FL-305 row. A re-analysis shows the WI FL-305 row stale. | `[add-equipment] added=FL-305` |
| 15 | Agent: *"Load the pharma tablet-plant demo"*, wait a minute, then *"What does ECO-<n> make stale?"* for the TP-01 change | Press SOP steps and the press matrix are stale; TP-02 is suggested for force and speed | `[load-demo-plant] profiles=pharma` |

To add the validator (step 11): Jira → the ECO project → Project settings → Workflows → edit → select the transition → Rules / Validators → **Change Ripple release gate** → Save and publish.

## 3. Before submitting: the judges' path

Judges install from the share link onto a fresh demo site as org admins. Test exactly that:

1. `forge deploy -e production`. Then in the developer console → Distribution → share link, install on a **second, fresh** demo site that has Rovo, for **Jira and Confluence**.
2. Run steps 1–10 there from scratch, including loading the demo without Rovo (the Jira page button).
3. Check `forge logs -e production` for errors.
