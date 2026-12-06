/**
 * State-based sync for lists of records with an `id`, shared between devices without a server.
 *
 * A replica stores every record as conflict groups: the values of a few related fields plus the
 * stamp of their last write. Merging keeps the newest stamp per group, so two devices that edit
 * different groups of one record both keep their edit, and the later edit wins within a group.
 * Merges are idempotent and order-free: a change delivered twice, late or out of order lands the
 * same. Deleting is a group too, so a deleted record keeps its fields as a tombstone and a later
 * write on any device can bring it back whole.
 *
 * Stamps come from a hybrid logical clock: wall-clock milliseconds, a counter for writes within
 * one millisecond or behind a clock seen from another device, and the device id to break ties.
 * They are fixed-width strings, so comparing two stamps is comparing two strings.
 */

/** When a group was last written, and by which device. Later stamps sort higher as strings. */
export type Stamp = string;

/** One conflict group of a record: its fields' values and the stamp of their last write. */
export interface Slot {
	stamp: Stamp;
	value: Record<string, unknown>;
}

/** Records by id, each as its conflict groups by name. */
export type Doc = Record<string, Record<string, Slot>>;

/** What one device knows: every record it has seen, the latest stamp it has seen, and its own id. */
export interface Replica {
	device: string;
	clock: Stamp;
	records: Doc;
}

/** Which conflict group each field belongs to. A field missing here is a group of its own. */
export type Groups = Readonly<Record<string, string>>;

/** The group that marks a record deleted (`{ deleted: true }`) or brought back. */
export const DELETED = '$deleted';

const MS_DIGITS = 15;
const COUNTER_DIGITS = 6;

const format = (ms: number, counter: number, device: string): Stamp =>
	`${String(ms).padStart(MS_DIGITS, '0')}.${String(counter).padStart(COUNTER_DIGITS, '0')}.${device}`;

/** The next stamp on `device`: later than `clock` and every stamp seen before, close to `now`. */
function tick(clock: Stamp, device: string, now: number): Stamp {
	const [ms = 0, counter = 0] = clock ? clock.split('.', 2).map(Number) : [];
	return ms >= now ? format(ms, counter + 1, device) : format(now, 0, device);
}

/** A replica for a device that has seen nothing yet. */
export const emptyReplica = (device: string): Replica => ({ device, clock: '', records: {} });

/** Field values as one string, independent of key order, to tell whether a group changed. */
const canonical = (value: unknown): string =>
	JSON.stringify(value, (_, part: unknown) =>
		part && typeof part === 'object' && !Array.isArray(part)
			? Object.fromEntries(Object.entries(part).sort(([a], [b]) => a.localeCompare(b)))
			: part
	);

/** Keys that would replace an object's prototype instead of setting a property; records from other devices may carry them. */
const unsafe = (key: string) => key === '__proto__';

function groupsOf(item: { id: string }, groups: Groups): Record<string, Record<string, unknown>> {
	const split: Record<string, Record<string, unknown>> = {};
	for (const [field, value] of Object.entries(item)) {
		const group = Object.hasOwn(groups, field) ? groups[field] : field;
		if (field === 'id' || value === undefined || unsafe(field) || unsafe(group)) continue;
		(split[group] ??= {})[field] = value;
	}
	return split;
}

const isDeleted = (record: Record<string, Slot> | undefined) => record?.[DELETED]?.value.deleted === true;

/**
 * Records this device's own edits: compares `list` with the replica and stamps every group that
 * changed, every new record, and a tombstone for every record that left the list, except records
 * `withheld` says this device keeps without showing them. Returns the same replica when nothing changed.
 */
export function record<T extends { id: string }>(
	replica: Replica,
	list: readonly T[],
	groups: Groups,
	now = Date.now(),
	withheld: (record: Record<string, Slot>) => boolean = () => false
): Replica {
	let clock = replica.clock;
	const write = (value: Record<string, unknown>): Slot => ({ stamp: (clock = tick(clock, replica.device, now)), value });
	const records = { ...replica.records };
	const kept = new Set<string>();

	for (const item of list) {
		kept.add(item.id);
		const before = records[item.id] ?? {};
		const split = groupsOf(item, groups);
		const after = { ...before };
		for (const group of new Set([...Object.keys(before), ...Object.keys(split)])) {
			if (group === DELETED) continue;
			const value = split[group] ?? {};
			if (canonical(before[group]?.value) !== canonical(value)) after[group] = write(value);
		}
		if (isDeleted(before)) after[DELETED] = write({ deleted: false });
		records[item.id] = after;
	}
	for (const [id, record] of Object.entries(records)) {
		if (!kept.has(id) && !isDeleted(record) && !withheld(record)) records[id] = { ...record, [DELETED]: write({ deleted: true }) };
	}

	return clock === replica.clock ? replica : { ...replica, clock, records };
}

/**
 * Takes in another device's records: the newer stamp wins per group, and the clock moves past
 * every stamp seen so this device's next edit sorts after them. Returns the same replica when
 * nothing was new.
 */
export function merge(replica: Replica, incoming: Doc): Replica {
	let clock = replica.clock;
	let changed = false;
	const records = { ...replica.records };
	for (const [id, groups] of Object.entries(incoming)) {
		if (unsafe(id)) continue;
		for (const [group, slot] of Object.entries(groups)) {
			if (unsafe(group)) continue;
			if (slot.stamp > clock) clock = slot.stamp;
			if ((records[id]?.[group]?.stamp ?? '') >= slot.stamp) continue;
			records[id] = { ...records[id], [group]: slot };
			changed = true;
		}
	}
	return changed ? { ...replica, clock, records } : replica;
}

/** Whole records with any group written after `after` (everything by default), to send to another device. */
export function changes(replica: Replica, after: Stamp = ''): Doc {
	return Object.fromEntries(
		Object.entries(replica.records).filter(([, groups]) => Object.values(groups).some((slot) => slot.stamp > after))
	);
}

/** The records that are not deleted, as plain objects in the order the replica first saw them. */
export function live<T extends { id: string }>(replica: Replica): T[] {
	return Object.entries(replica.records)
		.filter(([, groups]) => !isDeleted(groups))
		.map(
			([id, groups]) =>
				Object.assign({}, ...Object.entries(groups).flatMap(([group, slot]) => (group === DELETED ? [] : [slot.value])), { id }) as T
		);
}
