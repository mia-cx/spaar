# Design

A calm ledger: the numbers are the loudest thing on screen.

- **Type**: Inter Tight, tabular figures in tables and axes, proportional figures in the headline totals.
- **Colour**: warm off-white page, white surfaces; dark mode follows the system with its own steps. Income green and spending red appear only on signed amounts in the entry table, always with a sign. Chart categories use the seven validated dataviz series colours in first-use order, with grey for "Other".
- **Shape**: 6px controls, 12px cards, hairline borders, no shadows except the active segment of a toggle.
- **Layout**: entries are a spreadsheet you can type through (Enter on the last row adds one). The overview leads with totals, then the share bar, the category table with its view controls, then charts.
- **Tokens**: `src/routes/layout.css` (`@theme static`, so chart colours exist without utility classes).
