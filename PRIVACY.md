# Change Ripple: privacy policy

_Last updated: 17 December 2026_

Change Ripple is an Atlassian Forge app for Jira and Confluence. It runs entirely on Atlassian's Forge platform ("Runs on Atlassian"): it has no servers of its own, makes no calls outside Atlassian, and uses no third-party services.

## What the app reads

- The Jira engineering-change work items you analyse (summary and description), and the status of the revision tasks it created.
- Confluence pages that match the equipment in the change, found with Confluence search. Reads run **as the signed-in user**, so the app only sees pages that user can already see. The release gate runs as the app and re-reads only the pages linked to that change.

## What the app stores

All storage stays inside your Atlassian site:

- **Forge app storage:** the last analysis of each change (page IDs, titles, the matching lines and suggested text), Include/Skip decisions with their reason, the keys of revision tasks, and a release-readiness summary.
- **Confluence content property** on affected pages: which changes affect the page and any "not needed" reason from the page owner.

The app does **not** store personal data: no names, email addresses or Atlassian account IDs. Revision tasks are created in Jira and assigned to the page owner using Jira's own fields.

## Sharing

The app does not send, sell or share data with anyone. No data leaves Atlassian.

## Retention and deletion

Data is kept until the app is uninstalled, at which point Forge app storage is deleted by Atlassian. Content properties stay on the Confluence pages until removed.

## Contact

Questions: open an issue in the project repository.
