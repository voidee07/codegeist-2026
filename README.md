# Codegeist 2026 entry

Atlassian Codegeist 2026: *Build with context. Ship with confidence.* A Forge app that uses Atlassian context (Jira, Confluence, JSM, Bitbucket, Teamwork Graph, Rovo) to help teams act.

> Status: design. Idea: **Change Ripple** (Specialized Industries, manufacturing). See [docs/DESIGN.md](docs/DESIGN.md).

## Key dates
- **Submission deadline:** Tue Dec 22, 2026, 12:00 PM PT (Dec 23, 1:30 AM IST)
- Judging: Jan 5 – Feb 3, 2027 · Winners: ~Feb 15, 2027

## Hard requirements
- Forge app (`manifest.yml` + at least one Forge module) connected to at least one Atlassian product
- Installation link for judges ("start sharing your app"), plus full setup instructions
- Public YouTube demo under 5 min, showing the app working end to end, no copyrighted music
- Text description, an explanation of the tech requirement, and the chosen track and bonus

## Tracks (1st $15k / 2nd $8k / 3rd $5k each)
Software Teams · Business Teams · Specialized Industries

## Bonuses ($1.5k × 6 each; max 1 per project)
Rovo agents (`rovo:agent` / `rovo:agentConnector` / `rovo:skill` / `rovo:action`) · Atlassian MCP (`rovo:mcp`) · Teamwork Graph · Marketplace listing

## Judging (20% each)
Tech implementation · Design · Potential impact · Innovation · Presentation

## Dev environment
- Demo site: https://one-atlas-ffuo.atlassian.net (Jira + Confluence + JSM + Rovo, expires 2027-03-16)
- App: `change-ripple`, installed from the `development` environment on Jira and Confluence
- Requires Node ≥ 22.23 for Forge CLI 16

## Dev setup
```
npm install -g @forge/cli
forge login
forge create      # scaffold
forge deploy && forge install
forge tunnel      # live dev
```
