# Spaar

<a href="https://0rwx.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://0rwx.com/static/AI-W-dark.svg">
    <img alt="AI:W" src="https://0rwx.com/static/AI-W-light.svg" height="48">
  </picture>
</a>

Spaar is a household budget, at [spaar.maal.is](https://spaar.maal.is): each member types in their own income and expenses, then everyone reads the combined budget by category, period and date. Everything stays in this browser.

- **Members**: switch between people from the menu at the top right. Anyone can set a 4–8 digit PIN; switching to them then asks for it, and Lock puts the app behind it. The Entries page lists the entries of the person using the app; new entries always start there.
- **Entries** (`/`): one row per recurring payment or income. The sign beside each amount switches between money out (−, red) and money in (+, green); typing - or + in the amount does the same. The date is any day it is paid; the schedule repeats from there. "Others see" keeps an entry private: other members see it only inside its category total, a "Personal" total or a "Household" total, spread evenly over the year. Drag a column header's edge to resize it; double-click the edge to reset.
- **Overview** (`/overview`): totals per category in several periods side by side (averaged), or month by month as payments land (by date), plus charts for months, weeks, running balance and recipients. Expand a category and click an entry to correct it.

- **Backups**: the person menu exports your own entries as JSON, or encrypted with your PIN (PBKDF2-SHA-256 with a million iterations, AES-256-GCM), and imports either back into the person using the app. A short PIN slows guessing but does not stop a determined attacker with the file; use 8 digits for files you store elsewhere.
- **Excel export**: the Overview exports a workbook with a household overview, then an overview and an entries sheet per person. It holds only what you see: other people's private entries appear as their totals, never as the entries inside them.

- **Currencies**: each amount has its own currency (the household currency from the person menu by default). The overview shows everything in one currency of your choice, at the latest ECB rate or a 30-day or 1-year average, with a year of rate history per currency. Rates come from api.frankfurter.dev and are kept in the browser for offline use; only currency codes are sent.

- **Dutch tax and toeslagen**: each income entry says how it is taxed (net, gross wage, benefit or Wajong with tax withheld, gross with tax you pay yourself, or untaxed). The arrow before a gross income row opens its breakdown per payment: deductions before tax such as pension or ANW-hiaat, the tax (type the withheld amount from your payslip to match it exactly, or leave it to the yearly calculation), and the net. Expense rows open into their parts, like service costs inside the rent; only the bare rent counts for huurtoeslag. Once-a-year pay (holiday allowance, a 13th month) is its own entry and takes the extra tax it adds, like payroll's special rate. Tax is worked out per person on their whole year: withheld income shows as net, self-filed income (like a nanny under the home-services scheme) adds a monthly "Tax to set aside" covering income tax and the Zvw contribution. With "Calculate toeslagen" on (person menu), zorgtoeslag and huurtoeslag appear as income. All of it is an estimate: 2026 rules are official, 2027 tax rates are expected, and sources are in `docs/research/`.

Members can edit their own entries and every shared entry; only the owner changes what others see. PINs work like a streaming-app profile PIN: they keep housemates out of each other's entries in the app, but nothing is encrypted. Only a salted PBKDF2 hash of each PIN is stored. A forgotten PIN can't be reset yet.

## Agents

The app registers [WebMCP](https://webmachinelearning.github.io/webmcp/) tools on every page. They act as the member using the app, see what that member sees, and refuse to work while the app is locked:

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
pnpm dev:signal   # device pairing and sync; pnpm dev reaches it at /signal
pnpm check
pnpm test    # Dutch tax and toeslagen against official examples
pnpm build   # static site in build/
```
