import { persistentAtom } from '@nanostores/persistent';
import { currentEntries, ENTRY_GROUPS, type Entry } from './budget';
import { type Doc, emptyReplica, live, merge, type Replica, record } from './sync';

/** This device's replica of today's entries: every entry's conflict groups with their stamps, tombstones included. */
export const replica = persistentAtom<Replica>('budget:sync', emptyReplica(crypto.randomUUID()), {
	encode: JSON.stringify,
	decode: JSON.parse
});

/**
 * Stamps every change to today's entries, from any source (the table, dialogs, WebMCP tools,
 * imports), as this device's edit. Entries saved before sync existed are stamped on first run.
 * Returns the unsubscribe function.
 */
export const recordEdits = () =>
	currentEntries.subscribe((list) => {
		const next = record(replica.get(), list, ENTRY_GROUPS);
		if (next !== replica.get()) replica.set(next);
	});

/** Merges another device's entries into this one and shows the result. */
export function receive(incoming: Doc) {
	const next = merge(replica.get(), incoming);
	if (next === replica.get()) return;
	replica.set(next);
	currentEntries.set(live<Entry>(next));
}
