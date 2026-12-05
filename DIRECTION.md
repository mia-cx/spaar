# Direction

**Purpose**: assess a household budget quickly. Each member types their recurring payments and income as rows, then everyone sees where money goes per category, per period and per date, without seeing each other's private details.

**Heading**: an agent-friendly household budget: WebMCP tools let a browser agent seed and analyse the budget from bank exports or conversation. Real per-person privacy needs accounts and sync (likely WorkOS + D1), not yet started.

**State** (2026-12-05): members on one device with optional PINs, per-entry visibility, entries table with resizable columns, overview with averaged (multi-period) and by-date views, edit dialog, five charts, five WebMCP tools. Local only, no deploy.

**Decisions**
- State is nanostores persistent atoms in localStorage, not Dexie: a budget is hundreds of rows at most, and plain arrays keep every view a pure function of them.
- Amounts are signed (negative is money out) instead of an in/out column.
- A date anchors each schedule in both directions, so any year can be projected without start or end dates.
- Private entries reach other members only as totals per member and label (own category, Personal or Household), spread over every day so neither amounts nor dates of single payments leak into any view or chart.
- Members edit their own and all shared entries; only the owner changes visibility. New entries are only created on the Entries page.
- Member PINs follow Maal: a casual UI lock with a salted PBKDF2 verifier, not encryption. Switching to a member with a PIN asks for it; agents cannot add entries for another PIN-protected member.
- Client-only SvelteKit with adapter-static.
