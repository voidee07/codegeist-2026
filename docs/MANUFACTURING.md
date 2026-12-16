# Manufacturing: market and idea research (Dec 16, 2026)

## 1. Is manufacturing a real Atlassian customer base?
Yes, but it's secondary to software and IT. Manufacturers mostly use Atlassian for **engineering, IT and service** work, and less for shop-floor operations.
- Named customers:
  - Audi (Jira for thousands of feature requirements and road-test bugs)
  - Mercedes-Benz (software-defined vehicle)
  - Schaeffler (3,200 users)
  - Rockwell Automation
  - Watlow
  - Xometry
  - VSL (replaced a physical production board with Jira; a Forge app syncs SAP orders into Jira)
- Atlassian has a dedicated **JSM for manufacturing** page that pitches preventive maintenance and asset tracking through Assets.
- Partners such as Honicon describe running plant maintenance on JSM + Assets: assets are mapped, then maintenance tickets are generated automatically.
- **Gap:** there is no formal plant-floor JSM + Assets case study. Uptake on the plant floor is early, which is an opportunity.

## 2. Pain points (evidence)
| Pain | Evidence |
|---|---|
| **Recurring defects / CAPAs that don't stick** | Investigations stop at the first failure point, and closing a CAPA doesn't prove the fix worked (RAPS, Jul 2026). Lessons stay with people who leave (SafetyChain). Weak CAPA procedures have topped FDA inspection findings since FY2010. Aggregating CAPA data across sites revealed a common supplier (ETQ / Owen Mumford). |
| **Tribal knowledge loss (retirement wave)** | Maintenance workforce averages about 50 years old, with a third aged 55+. Up to 70% of critical maintenance know-how is undocumented. Juniors take up to 3.5× longer on routine tasks (BCG). Only 7% of firms consistently capture knowledge from retirees (ATD). |
| **Engineering changes don't reach the floor** | The CAD model is updated but the floor uses yesterday's drawing. Suppliers keep ordering obsolete parts. Organizations struggle to prove who approved what (Autodesk). Operators work from outdated work instructions (Siemens). |
| **Traceability for regulated industries** | ISO 26262 / ASPICE require traceability, and Jira + Confluence need plugins to provide it (Jama, Altium). |

## 3. Competitive landscape
- **Marketplace:** *Clearlane CAPA & Nonconformance* covers forms, 5-Why and e-signatures. *Qity Quality Events* covers CAPA, NC and deviations, and has 0 installs. Both are **workflow/forms** apps; neither does **cross-event pattern detection or context**.
- **Codegeist 2025 Specialized winners:**
  - 1st: FleetOps (incident reporting + Rovo)
  - 2nd: YardMaster (yard logistics + Rovo)
  - 3rd: Compliant Workflows

  **Both of the top two also won the Rovo bonus.** A pure "incident reporting" idea now overlaps FleetOps, so we need a different angle.

## 4. Candidate ideas
1. **Plant Memory (recurrence + CAPA effectiveness).** On a new fault in JSM, the agent:
   - finds similar past events on the same asset or asset class (Assets),
   - shows the root causes found before and flags recurrence,
   - checks whether the last CAPA was closed and whether the problem came back after closure (an ineffective CAPA),
   - drafts a 5-Why grounded in that evidence.

   Outputs: a linked request, a CAPA task, and a Confluence report.
2. **Veteran's Notebook (tribal knowledge capture).** When a senior tech resolves a fault:
   - the agent asks 3 targeted questions, writes a troubleshooting card to Confluence, and links it to the asset;
   - next time a junior gets a fault on that asset, the agent surfaces "what worked last time, and who knows".

   Could be a feature of #1.
3. **Change Ripple (ECO → stale SOP detector).** When an engineering change is approved in Jira, the agent:
   - finds every Confluence SOP or work instruction that references the affected part, asset or line,
   - shows exactly which sections are stale,
   - creates revision tasks for each document owner,
   - blocks the ECO from closing until they're updated.

   It's the most novel idea and has no direct Marketplace competitor found.
4. **Shift Handover agent.** Compiles open faults, safety holds and in-progress work per line into a handover page; the incoming shift asks follow-up questions. Lower novelty.
5. **Audit evidence pack.** Assembles a CAPA or audit trail for FDA/ISO inspection. Overlaps "Compliant Workflows" (3rd place, 2025).

## Sources
- https://www.atlassian.com/software/jira/service-management/manufacturing
- https://www.atlassian.com/customers/audi · https://www.atlassian.com/customers/schaeffler · https://www.atlassian.com/customers/rockwell-automation · https://atlassian.com/customers/watlow · https://www.atlassian.com/customers/xometry
- https://community.atlassian.com/forums/JSM-News-Discussions-articles/USE-CASE-JSM-for-non-IT-teams-How-a-manufacturing-team-went-from/ba-p/3112474
- https://honicon.com/en/?p=12135
- https://www.raps.org/resource/why-quality-issues-keep-coming-back-and-how-to-stop-them-for-good.html
- https://safetychain.com/blog/why-your-capa-keeps-failing-and-why-its-not-your-operators-fault
- https://www.etq.com/blog/what_elite_quality_teams_see_in_their_capa_data_that_everyone_else_misses
- https://insider.thefdagroup.com/p/why-capa-system-isnt-driving-improvement
- https://www.bcg.com/publications/2025/the-maintenance-talent-crunch-in-materials-processing
- https://www.td.org/content/atd-blog/knowledge-exodus-from-the-silver-tsunami-in-the-industrial-products-sector-it-is-ai-or-bust
- https://www.autodesk.com/blogs/design-and-manufacturing/engineering-change-management-process/
- https://blogs.sw.siemens.com/teamcenter-manufacturing/2026/09/07/improving-shop-floor-execution-with-clear-current-work-instructions/
- https://marketplace.atlassian.com/apps/2309772703/capa-nonconformance-for-jira-by-clearlane
- https://marketplace.atlassian.com/apps/3669831043/quality-events-for-jira
- https://www.atlassian.com/blog/developers/meet-the-winners-of-codegeist-2025-atlassian-williams-racing-edition
