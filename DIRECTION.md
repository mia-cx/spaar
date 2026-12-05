# Direction

**Purpose**: assess a personal budget quickly. Type recurring payments and income as rows, then see where money goes per category, per period and per date.

**Heading**: an agent-friendly budget tool: WebMCP tools let a browser agent seed and analyse the budget from bank exports or conversation.

**State** (2026-12-05): entries table, overview with averaged (multi-period) and by-date views, five charts, five WebMCP tools. Local only, no deploy.

**Decisions**
- State is a nanostores persistent atom in localStorage, not Dexie: a budget is hundreds of rows at most, and one JSON array keeps every view a pure function of it.
- Amounts are signed (negative is money out) instead of an in/out column.
- A date anchors each schedule in both directions, so any year can be projected without start or end dates.
- Client-only SvelteKit with adapter-static.
