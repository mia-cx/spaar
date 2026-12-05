# Budget

<a href="https://0rwx.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://0rwx.com/static/AI-W-dark.svg">
    <img alt="AI:W" src="https://0rwx.com/static/AI-W-light.svg" height="48">
  </picture>
</a>

A budget you type in as rows and read back by category, period and date. Everything stays in your browser.

- **Entries** (`/`): one row per recurring payment or income. Negative amounts are money out. The date is any day it is paid; the schedule repeats from there.
- **Overview** (`/overview`): totals per category in several periods side by side (averaged), or month by month as the payments actually land (by date), plus charts for months, weeks, running balance and recipients.

## Agents

The app registers [WebMCP](https://webmachinelearning.github.io/webmcp/) tools on every page, so a browser agent can seed and read the budget:

| Tool | Does |
| --- | --- |
| `add-budget-entries` | Adds many entries at once; frequencies like "monthly" or "every 6 weeks" |
| `list-budget-entries` | Lists entries with ids |
| `get-budget-overview` | Per-category totals and the heaviest months and weeks of a year |
| `update-budget-entry` | Changes one entry |
| `delete-budget-entries` | Deletes by id, or all |

WebMCP runs in Chrome 149+ behind `chrome://flags/#enable-webmcp-testing` (or the origin trial).

## Develop

```sh
pnpm install
pnpm dev
pnpm check
pnpm build   # static site in build/
```
