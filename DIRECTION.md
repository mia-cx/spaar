# Direction

**Purpose**: assess a Dutch household's budget quickly. Each member types their recurring payments and income as rows, then everyone sees where money goes per category, per period and per date, without seeing each other's private details. The app knows Dutch tax and benefits, so members can enter income the way they are paid: net from an employer, gross with tax withheld (wage or benefit such as Wajong), or gross with tax they pay themselves (a nanny under the home-services scheme).

**Heading**: combined household budgeting and bookkeeping for small businesses. Mia's sole proprietorship should fit in once it earns: business revenue, costs and VAT kept apart from the household, its profit flowing into the owner's tax, and money moving between the business and the household. Planned around the recurring-entry model first; actual transactions (bank import) come with bookkeeping. WebMCP tools let a browser agent seed and analyse the budget. Sync is planned peer-to-peer: devices pair with a shared key, a small signaling server introduces them, and WebRTC carries end-to-end encrypted data directly (TURN relay as fallback). No financial data is stored on our servers. Each member's device then sends others only what they may see, which makes private entries private for real. Not yet started.

**State** (2026-12-05): members on one device with optional PINs, per-entry visibility, full-width entries table with resizable, reorderable and hideable columns, related entries added as estimates, a tax kind per income entry, overview with averaged (multi-period) and by-date views, edit dialog, five charts, five WebMCP tools. Dutch income tax (2026 official, 2027 expected), Zvw on self-filed income, zorgtoeslag and huurtoeslag, tested against the examples in `docs/research/`. Local only, no deploy.

**Decisions**
- State is nanostores persistent atoms in localStorage, not Dexie: a budget is hundreds of rows at most, and plain arrays keep every view a pure function of them.
- Amounts are signed (negative is money out) instead of an in/out column.
- A date anchors each schedule in both directions, so any year can be projected without start or end dates.
- Private entries reach other members only as totals per member and label (own category, Personal or Household), spread over every day so neither amounts nor dates of single payments leak into any view or chart.
- Members edit their own and all shared entries; only the owner changes visibility. New entries are only created on the Entries page.
- Member PINs follow Maal: a casual UI lock with a salted PBKDF2 verifier, not encryption. Switching to a member with a PIN asks for it; agents cannot add entries for another PIN-protected member.
- Tax is worked out per member on their whole yearly box 1 income, as the final assessment would. Withheld income (wage, benefit, Wajong) shows as its net share of the tax on it alone, like payroll withholds; self-filed income stays gross and adds a monthly "Tax to set aside" for the extra tax it causes on assessment plus the Zvw contribution; net-entered income is grossed up only to estimate the toetsingsinkomen for toeslagen.
- Regular withheld pay carries the tax on regular pay alone and once-a-year pay (holiday allowance, 13th month) the extra tax it adds, matching payroll's normal table and special rate (40.20% on Mia's 2026 payslip). Deductions before tax are named lines per payment, shown in an expandable breakdown.
- The eenmanszaak tax set-aside cannot be a flat percentage (about 4% of profit at €20k, 13% at €40k, 34% at €100k in 2026), so business profit will run through the same yearly model; see docs/research/nl-other-income.md.
- Calculated entries (tax set-asides, benefits, private totals) are derived on every read, never stored, and cannot be edited.
- Related entries are added once per source entry, marked as estimates until the owner changes or keeps the amount.
- Amounts keep their own currency. Tax and benefits are worked out in euros; the budget is then shown in the viewer's display currency at the latest ECB rate or a 30-day or 1-year average (Frankfurter API). Entries in a currency without a known rate are left out of totals rather than counted as euros.
- Backups hold one member's own entries only. Encrypted backups derive an AES-256-GCM key from that member's PIN (PBKDF2, a million iterations); importing adds the entries to whoever is using the app and never overwrites another member's entry.
- Client-only SvelteKit with adapter-static.
