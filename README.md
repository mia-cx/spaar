# Household budget

<a href="https://0rwx.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://0rwx.com/static/AI-W-dark.svg">
    <img alt="AI:W" src="https://0rwx.com/static/AI-W-light.svg" height="48">
  </picture>
</a>

A household budget: each member types in their own income and expenses, then everyone reads the combined budget by category, period and date. Everything stays in this browser.

- **Members**: switch between people from the menu at the top right. The Entries page lists the entries of the person using the app; new entries always start there.
- **Entries** (`/`): one row per recurring payment or income. Negative amounts are money out. The date is any day it is paid; the schedule repeats from there. "Others see" keeps an entry private: other members see it only inside its category total, a "Personal" total or a "Household" total, spread evenly over the year. Drag a column header's edge to resize it; double-click the edge to reset.
- **Overview** (`/overview`): totals per category in several periods side by side (averaged), or month by month as payments land (by date), plus charts for months, weeks, running balance and recipients. Expand a category and click an entry to correct it.

Members can edit their own entries and every shared entry; only the owner changes what others see. Privacy here is a courtesy between people sharing one device, not a security boundary: anyone can switch members.

## Agents

The app registers [WebMCP](https://webmachinelearning.github.io/webmcp/) tools on every page. They act as the member using the app and see what that member sees:

| Tool | Does |
| --- | --- |
| `add-budget-entries` | Adds many entries at once, for any member by name (new names join the household) |
| `list-budget-entries` | Lists visible entries with ids, and other members' private totals |
| `get-budget-overview` | Per-category totals and the heaviest months and weeks of a year |
| `update-budget-entry` | Changes one entry you may edit |
| `delete-budget-entries` | Deletes by id, or all of your own |

WebMCP runs in Chrome 149+ behind `chrome://flags/#enable-webmcp-testing` (or the origin trial).

## Develop

```sh
pnpm install
pnpm dev
pnpm check
pnpm build   # static site in build/
```
