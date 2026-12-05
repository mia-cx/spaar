# Agents

The README and CONTRIBUTING.md carry the 0rwx AI:W disclosure.

- State lives in nanostores persistent atoms: entries and the entry model in `src/lib/budget.ts` (`entries` is the budget being shown, current or projected; write through `setEntries` or the helpers, never `currentEntries`, except for backups), members and visibility in `src/lib/household.ts`, view settings and column widths in `src/lib/view.ts`.
- Every view reads `visibleEntries`: the current member's and shared entries in full, other members' private entries folded into per-member totals spread daily (`visibleTo`). Never render `entries` directly outside the entries page's own rows.
- The UI and the WebMCP tools (`src/lib/webmcp.ts`) write through the same functions. Entry inputs are shared snippets in `src/lib/EntryFields.svelte`.
- Charts are hand-written SVG in `src/lib/charts/`, following the dataviz rules: thin marks, one axis, colours from `--color-series-*` tokens.
- Import from `src/lib` with `#lib/<file>.js`.
- The app is Spaar, at spaar.maal.is (staging.spaar.maal.is for main). Work is tracked as GitHub issues on mia-cx/spaar; the peer-to-peer sync plan is PRD #1 with its slices as sub-issues.
- Every pull request that changes the app adds a changeset (`pnpm changeset`). Pushes to main deploy to staging and update the release pull request; merging that deploys production (`.github/workflows/release.yml`, adapted from Maal).
