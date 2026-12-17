# Change Ripple

**When an engineering change updates a setting, Change Ripple finds every SOP, work instruction and checklist that still states the old value, down to the exact step or table row. It then gets each one fixed before the change is released.**

A Forge app for Jira and Confluence with a Rovo agent. Codegeist 2026 entry: Specialized Industries track (manufacturing), Rovo Agent bonus.

## The problem

A plant raises an engineering change (ECO) such as "FL-208 bolt torque 12 → 14 Nm". The change is approved in Jira, but the shop floor works from Confluence SOPs, torque tables, PM checklists and handover notes that still say 12 Nm. Finding them means searching by hand, and a missed one means the old value is used on the line.

## What it does

| Where | What you get |
|---|---|
| **Rovo agent** "Change Ripple" | Ask *"What does ECO-1 make stale?"* It lists each affected page and the step or row, the current text, a suggested rewrite and the evidence, plus related equipment that shares the old value. It can add confirmed equipment to the change, create revision tasks and load a demo plant. |
| **Jira panel** on the change | Findings per page with evidence chips and **Include / Skip** (with a reason), a release-readiness banner, and **Create revision tasks**: one task per page, assigned to the page owner and linked to the change. |
| **Workflow gate** (validator) | Blocks the release (*Done*, or any transition you add it to) while findings are undecided, pages lack a task, or tasks are still open. When every task is closed it **re-reads the pages**: a closed task whose page still says the old value is not enough (*"ECO-9 is closed, but SOP-031 still says: V-201 … 40"*). |
| **Confluence badge** (byline) | "Outdated by ECO-1" on affected pages, re-checked live, so it clears as soon as the page is fixed. The page owner can mark it "not needed" with a reason, which syncs back to Jira as a Skip. |
| **Jira home page** (Apps → Change Ripple) | Load or refresh a demo plant without Rovo, turn on the release gate in one click, and links to the demo changes. |

### How it decides

It uses rules, not guesses. Every finding has an explainable evidence score (see [docs/DESIGN.md](docs/DESIGN.md) D13–D23):
- **Equipment:** the tag in any spelling (FL-208, FL 208, fl208), or an alias from the equipment register ("Flange 208"). Look-alikes (FL-208A) don't match.
- **Parameter:** the parameter or a synonym (torque, tighten…).
- **Old value:** with its unit, including converted units (12 Nm = 8.85 ft·lb, 60 °C = 140 °F, bar/psi).
- **Buckets:** **Stale** (all signals in one step or row), **Needs review** (ranges like 10–14 Nm, history lines, or equipment only implied by "all Line 2"), **Mention**, **Up to date**.
- **Scope:** it never widens a change by itself. The same value on *other* equipment is offered as related equipment for you to confirm.

There's no paid key and no data leaves Atlassian. An optional Forge LLM second opinion on *Needs review* findings exists behind a flag and is off by default.

## Try it (judges)

1. **Install** the app from the **[installation link](https://developer.atlassian.com/console/install/5e088915-cefe-43ce-93f9-3cfb33929917?signature=AYABeG6aIikx%2BVvkgwUAnyPxH34AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBlTijy%2F3EwsWVvsLwzrNB%2FgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLNYRnQAbD%2B%2Fx%2B2dMgIBEIA7rjzYxLRwcmCJE6eFL3qOlHuNSqeLeC9viHhV8SBnfeZzc3c7yAdY4Lcce6N5VIQaVOAZtYNTdVojkDcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH4hIOGsKIeHTp72TmTiJhzAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMseqT96KXPI7vAPq7AgEQgDt2pVJFTtwbwW%2FnyRLnlKnWERaTiYJLhDvYoqDEn16Y6AGQwiEzRJbIKUngTuCIDlgr8vljDljGm3ao%2BQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAc8G0CFmN%2FFvsXvdJeLigZkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAztFolamSoQEu3gWb4CARCAO3X3JSMnaMNMmfCsLy%2F4T0xlhsAYkkUa1KixJvKHXfontJsEWZSBJWMF26m0Q%2BZl9VqXpv2KXat4BOE6AgAAAAAMAAAQAAAAAAAAAAAAAAAAAAGV2CaugmkxOWibMc9O5c7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLthELDen%2BSVoLTLh7vmmhP0pAMcDpSCAIo027dbAqA4IXEV%2Fn%2FUFX3z9O3CYZdn8tYcg0PAADoNvm1lHH5f6LfjJ0%3D&product=confluence&product=jira)** (Jira and Confluence). Rovo is needed only for the agent; the panel, badge, gate and home page work without it.
2. **Load a demo plant.** In Jira open **Apps → Change Ripple** and click **Load: Assembly line** (or the pharma plant). Or, with Rovo, ask the **Change Ripple** agent *"Load the assembly-line demo plant"*. This creates a Confluence space of SOPs and a Jira project **ECO** with example changes. Wait about a minute for search to index the pages.
3. **Ask the agent** *"What does ECO-1 make stale?"*. When it asks about FL-305, answer **"Yes, add FL-305"** or **"No"**.
4. **Open ECO-1 in Jira** and click the **Change Ripple** app icon to add the panel. Include or skip the findings, then click **Create revision tasks**.
5. **Open a flagged page** in Confluence (e.g. *SOP-017 Flange assembly*). The byline shows **Outdated by ECO-1**. Change 12 Nm to 14 Nm and reload: the badge clears. A page owner can also click the badge → **Not needed for this page** with a reason. Jira picks this up as a Skip, and the page no longer holds the release.
6. **Turn on the release gate (one click).** On **Apps → Change Ripple**, click **Set up release gate** (needs a Jira admin, which the person installing the app is). It adds the validator to the ECO workflow's step into *Done*. Then move ECO-1 to *Done*: it is blocked while pages lack a task, blocked again if a task is closed but its page still says 12 Nm, and allowed once every page states 14 Nm. To add it by hand instead: Jira settings → Work items → Workflows → ECO workflow → transition into *Done* → Validators → **Change Ripple release gate**.

To refresh demo pages after an update, say *"Refresh the assembly demo plant"*.

## Architecture

```
Rovo agent ── actions ──┐
Jira panel ── resolver ─┼─> review service ─> analysis engine (pure JS, src/core)
Workflow validator ─────┤        │                ├─ facts from the ECO change table
Issue-updated trigger ──┘        │                ├─ targeted CQL search + alias search
                                 │                ├─ page split into steps / rows
                                 │                └─ evidence scoring, units, ranges
                                 ├─ Forge KVS: analysis, decisions, tasks, readiness
                                 └─ Confluence content property ─> byline badge (live re-check)
```

- Every Atlassian call runs **as the user**, so nobody sees a page they couldn't already open. The validator runs as the app (there is no user at that moment): it reads task statuses and re-reads the affected pages, nothing else.
- Logs are one line per action with counts and timings (`forge logs`).

## Development

```
npm install
npm test                 # 141 tests: end-to-end journey + industry cases (vitest)
forge lint
forge deploy -e development
forge install --upgrade  # after scope changes
```

Requires Node ≥ 22.23 and Forge CLI 16. Design notes and decisions: [docs/DESIGN.md](docs/DESIGN.md). Architecture and user journey: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Testing guide: [docs/TESTING.md](docs/TESTING.md). Research: [docs/RESEARCH.md](docs/RESEARCH.md), [docs/MANUFACTURING.md](docs/MANUFACTURING.md).

## Limitations

- Reads Confluence page bodies only. PDF, Word and scanned attachments are not analysed.
- The ECO needs a change table (Item | Parameter | From | To), or a summary like "FL-208 torque 12 → 14 Nm".
- Analysis runs inside a 25–55 s request and checks up to 40 candidate pages. Background analysis and a tag index for large libraries are on the roadmap ([docs/DESIGN.md](docs/DESIGN.md) §9).
