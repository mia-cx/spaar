# Agents

The README and CONTRIBUTING.md carry the 0rwx AI:W disclosure.

- State lives in nanostores persistent atoms (`src/lib/budget.ts`, `src/lib/view.ts`); the UI and the WebMCP tools (`src/lib/webmcp.ts`) both write through the same functions.
- Charts are hand-written SVG in `src/lib/charts/`, following the dataviz rules: thin marks, one axis, colours from `--color-series-*` tokens.
- Import from `src/lib` with `#lib/<file>.js`.
