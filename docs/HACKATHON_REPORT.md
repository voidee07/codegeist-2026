# Codegeist 2026: how to win, where we stand, what's left

Researched Dec 16, 2026. The Devpost rules page blocks automated fetches, so the rules below come from Atlassian posts and from third-party summaries that agree with each other. **Re-read https://codegeist2026.devpost.com/rules yourself before submitting.**

## 1. How judging works

- **Stage 1 (pass/fail):** does the entry fit the theme and use the required tools (a Forge app with a manifest and at least one module, integrated with an Atlassian product)?
- **Stage 2:** five criteria at 20% each. Ties are broken in this order.

| Criterion | What judges look for (from the rules summaries) | Change Ripple today | Gap |
|---|---|---|---|
| **Technological implementation** | "A genuine, working, non-trivial implementation", not a thin wrapper or one hardcoded demo path | Deterministic engine: tag spellings, register aliases, unit conversion, ranges, sibling equipment. Two demo profiles. Five Forge module types plus a Rovo agent with 4 actions. Two-way Jira↔Confluence sync. 108 tests, including a 22-step end-to-end test. | Show that it isn't hardcoded: in the video, edit a page live or analyse a change you type yourself. |
| **Design** | "A complete, coherent product experience", not a proof of concept | One journey across Rovo, a Jira panel, a Jira gate and a Confluence badge, with human Include/Skip throughout. | Untested on the real site for the newest pieces. Polish the panel copy and spacing. Add a screenshot pass. |
| **Potential impact** | "A credible, specific case for a real problem for a real audience" | Manufacturing change control (ECO → SOP drift): a known audit and quality failure. Atlassian manufacturing customers are listed in docs/MANUFACTURING.md. | Put one concrete line in the video and description, e.g. a missed SOP update leads to wrong torque on the line, a quality escape and an audit finding. |
| **Innovation** | A new concept that differs from what exists | Change *propagation* from a structured engineering change into the steps and rows of unstructured SOPs, with a release gate. | A 2026 community entry, "Rulebook", also gates Jira transitions on Confluence pages (policy approvals). Frame us explicitly: **parameter-level change propagation into document text and tables**, not page approval. |
| **Presentation** | A video under 5 minutes that "clearly shows the project working end to end" | — | Not started. |

**What past winners did** (Atlassian winner posts):
- **2025, Specialized Industries:**
  - 1st, **FleetOps:** fleet incidents in JSM plus a Rovo agent over Assets.
  - 2nd, **YardMaster:** yard logistics across Jira and Confluence.
  - **Both also won Best Rovo Apps.** A specific industry workflow plus a domain Rovo agent is a proven combination, and it's ours.
- **2024:** Rovo winners (Runbook Rabbit, Budgety, Campaign Analyser) used the agent as a domain helper over real product data, not as a generic chatbot.
- **Polish:** many winners are Marketplace vendor teams, so product-grade polish is the bar.

## 2. Deliverables checklist

| Deliverable | Requirement | Status |
|---|---|---|
| Forge app with ≥1 module, integrated with an Atlassian product | Hard requirement | ✅ Jira + Confluence + Rovo |
| **Installation link** ("start sharing your app") | Must install on a judge's test site and work as shown. Sharing links install the **production** environment. | ❌ Not created. Needs a production deploy, then testing the link on a **fresh** demo site with Rovo, for both Jira and Confluence. |
| Setup instructions for every configuration step | Required | 🟡 The README "Try it" section exists. Update it for the new Jira home page and the validator steps. |
| **Demo video** | Public YouTube, **under 5 minutes** (judges needn't watch past 5), shows it working end to end, no copyrighted music or third-party trademarks | ❌ |
| Text description + how it meets the tech requirement | Required | 🟡 Draft from the README and docs/ARCHITECTURE.md |
| Category | Specialized Industries | ✅ decided |
| Bonus | Best Rovo Agent (needs `rovo:agent`). Reportedly only one bonus can be chosen on the form. | ✅ `rovo:agent` + 4 actions |
| English, new or rebuilt on Forge during the period | Required | ✅ |
| Repository | Not required in 2026 sources | Optional (ours is private) |
| No `licensing` in the manifest | It disables the sharing link | ✅ none |

## 3. How judges test, and what that means for us

- Judges install from the link as **org admins** on Atlassian's **pre-populated demo sites**, and connect Confluence when instructed. An Atlassian Forge product manager said so in the community forum. Apps may create labelled test data, and preview features are fine.
- It's **not confirmed** that Rovo is enabled on judges' sites, so the core flow must work without Rovo. → **Fixed today:** a **Jira page (Apps → Change Ripple)** loads or refreshes either demo plant without Rovo. The panel, gate and badge never needed Rovo.
- The link must keep working through judging (to **Feb 3, 2027**). Keep the Developer Space in good standing: a billing banner about Jan 1, 2027 has been reported in the community, with no official answer.
- Possible pitfalls:
  - The site picker shows no options if the installer isn't an admin.
  - Platform incidents can break links. Re-test the link the day you submit.

## 4. Does community interaction matter?

- **It isn't scored.** The five criteria above are the only ones, and there's no People's Choice prize in 2026 sources.
- **It helps indirectly:**
  - **Install swaps:** a 2026 community thread runs "swap a 10-minute install test". Peers caught broken counts and confusing labels before judges did. Strongly recommended: one swap on a fresh site is our best rehearsal of the judges' path.
  - **Organiser answers** to rule questions come through the community forum.
  - A short "feedback wanted" post gives you outside eyes on the video and description. It also stakes out the idea, which helps given the overlap with "Rulebook".

## 5. Why entries lose

1. **The install link fails, or the app doesn't work on a fresh site.** This is the biggest risk. Our data comes from a seed, so test the seed on a fresh site.
2. **Video over 5 minutes, or it doesn't show the product working.** Open with the problem in 15 seconds, then the product.
3. **A thin wrapper or a single hardcoded path.** Avoid by showing live edits and a second profile.
4. **Unclear setup.** The validator needs admin steps, so document them, and the demo must still work without them.

## 6. Where we stand, and the plan to Dec 22

**Built and deployed to development:**
- The agent (analyse, add equipment, revision tasks, load/refresh demo).
- The Jira panel and release gate.
- The ECO-edited trigger.
- The Confluence badge with page-owner dismissal.
- The Jira home page for loading demo data without Rovo.
- 108 tests.

| Date | Task |
|---|---|
| Dec 16–17 | You run docs/TESTING.md §2 on the demo site; I fix what you find. Polish panel copy. |
| Dec 18 | **Production deploy + share link.** Install on a fresh demo site with Rovo (Jira + Confluence) and run the judge path from scratch. Post an install-swap in the community. |
| Dec 19 | Write the video script (≤ 4:30): problem (20 s) → ECO-1 in Rovo → panel decisions → tasks → Marco fixes a page and the badge clears → gate blocks, then allows → pharma profile in 20 s → architecture (20 s). |
| Dec 20 | Record and edit. Write the Devpost description. |
| Dec 21 | Fix anything from the swap feedback. Re-test the link. |
| Dec 22 (IST evening at the latest) | Submit: link, video, description, category, bonus. Re-test the link after submitting. |

**Nice to have, only if time allows:**
- A "Remove demo data" button.
- A clearer empty state when a work item has no change table.
- The scaling items (background analysis, tag index) stay on the roadmap and are mentioned in the description.

## Sources

- Rules summaries: https://youthworkshub.org/34789 · https://hiretoday.in/competitiondetails/40000270 · https://dapp.ing/hackathons/codegeist-2026 · rules page (snippet only): https://codegeist2026.devpost.com/rules
- 2026 announcement: https://community.developer.atlassian.com/t/heads-up-developers-codegeist-2026-is-officially-open/103506
- Judges' sites, admin install, preview features: https://community.developer.atlassian.com/t/codegeist-2026-questions-about-judges-sites-and-rules-access-review-app/104621
- Rovo on demo sites, not dev sites: https://community.developer.atlassian.com/t/rovo-agents-chat-not-appearing-on-new-cloud-developer-bundle-site-cant-test-forge-rovo-agent-rovo-mcp-app-for-codegeist/104157
- Production-only share links: https://community.developer.atlassian.com/t/can-judges-install-a-codegeist-app-that-uses-rovo-skill-eap-development-environments-only/104416
- Licensing breaks the share link: https://community.developer.atlassian.com/t/codegeist-2026-two-installation-links-and-which-bitbucket-plan-do-judges-test-on/103715
- Bonus choice and billing banner: https://community.developer.atlassian.com/t/codegeist-2026-bonus-prize-choice-teamwork-graph-on-judges-sites-and-developer-space-billing/104835
- Install-swap thread: https://community.developer.atlassian.com/t/codegeist-2026-swap-a-10-minute-install-test-my-link-in-your-site-yours-in-mine/103885
- Overlapping entry "Rulebook": https://community.developer.atlassian.com/t/feedback-wanted-rulebook-codegeist-2026-enforces-confluence-policy-pages-at-jira-transitions/104747
- Past winners: https://www.atlassian.com/blog/developers/meet-the-winners-of-codegeist-2025-atlassian-williams-racing-edition · https://www.atlassian.com/blog/developer/codegeist-2024-winners · https://www.atlassian.com/blog/development/codegeist-unleashed-2023-winners
- Atlassian advice: https://www.atlassian.com/blog/developers/codegeist-2025-kickoff · https://www.atlassian.com/blog/developer/codegeist-2025-forge-app-examples · https://www.atlassian.com/blog/developer/codegeist-2024-inspo
