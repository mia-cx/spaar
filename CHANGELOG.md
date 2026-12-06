# spaar

## 0.1.0

### Minor Changes

- 7eed764: Devices that can't connect directly, or browsers without WebRTC, now connect through the sync server instead, end-to-end encrypted.
- bcb54b0: First release: a local-first household budget with members and private entries, Dutch tax and toeslagen, currencies, a projected budget beside the current one, shared expenses, grouping and sorting, Excel export, and encrypted backups.
- 3af14fb: Pair your devices: Devices in the header shows a QR code to scan with another device, and the devices connect directly. They don't exchange budget data yet.
- 5160ff9: Private entries of someone with a PIN now stay on the devices where their PIN was entered. Other devices only get their totals, and the budget still adds up the same everywhere.
- 5c0e275: Paired devices now share the budget: entries, projections, people (with their PINs) and household settings stay the same on every device, and edits made offline merge when devices meet again.
- 5dfa329: Every change to your entries is now stamped for syncing between devices. Nothing leaves your device yet.
- 70e67cc: Each connected device shows a row of emoji. If the other device shows the same emoji, no one else can read what your devices sync.

### Patch Changes

- 85d5a72: The caret on the category and account fields now opens every suggestion; typing narrows them.
- 5ef1895: Pairing and sync connect through the app's own address, so they work wherever Spaar runs.
