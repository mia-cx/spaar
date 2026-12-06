/**
 * Syncs this device's budget with the household's other connected devices: today's entries, the
 * projection, members (with their PIN locks) and household settings. Each is a collection with its
 * own replica (see sync.ts). Every change to a collection's stores, from any source (the table,
 * dialogs, WebMCP tools, imports), is stamped as this device's edit and sent to every connected
 * device; a device that connects gets everything. What arrives is merged and shown.
 *
 * Use: `startSync()` once while the app runs (returns the function that stops it).
 */
import { persistentAtom } from '@nanostores/persistent';
import type { ReadableAtom, WritableAtom } from 'nanostores';
import { currentEntries, ENTRY_GROUPS, type Entry, projection, type Projection } from './budget';
import { adoptMembers, householdSettings, type Member, members } from './household';
import { broadcast, onMessage, peers, send } from './peer';
import { changes, type Doc, emptyReplica, type Groups, live, merge, type Replica, record } from './sync';

const json = { encode: JSON.stringify, decode: JSON.parse };

/**
 * Set while a device that just paired, with nothing of its own yet, waits for the household. It
 * records nothing until then, so its default member and settings never overwrite the household's.
 */
export const joining = persistentAtom<boolean>('budget:joining', false, json);

interface Collection {
	replica: WritableAtom<Replica>;
	/** The stores whose changes are recorded. */
	sources: ReadableAtom<unknown>[];
	/** The collection's records as this device has them now. */
	read: () => readonly { id: string }[];
	/** Shows merged records on this device. */
	show: (merged: Replica) => void;
	groups: Groups;
}

const replicaAt = (key: string) => persistentAtom<Replica>(key, emptyReplica(crypto.randomUUID()), json);

/** The household settings travel as one record. */
const HOUSEHOLD = 'household';
/** A projected entry is changed (the whole projected entry) or removed; both are one conflict group. */
type Projected = { id: string; change: Entry } | { id: string; removed: true };

/** Collections in the order a connecting device receives them: who is in the household before what they own. */
const COLLECTIONS = {
	household: {
		replica: replicaAt('budget:sync:household'),
		sources: [householdSettings],
		read: () => [{ id: HOUSEHOLD, ...householdSettings.get() }],
		show: (merged) => {
			const [{ id: _, ...settings } = { id: HOUSEHOLD, benefits: false }] = live<{ id: string } & ReturnType<typeof householdSettings.get>>(merged);
			householdSettings.set(settings);
		},
		groups: {}
	},
	members: {
		replica: replicaAt('budget:sync:members'),
		sources: [members],
		read: () => members.get(),
		show: (merged) => adoptMembers(live<Member>(merged)),
		groups: {}
	},
	entries: {
		// The first collection synced, kept at its original key.
		replica: replicaAt('budget:sync'),
		sources: [currentEntries],
		read: () => currentEntries.get(),
		show: (merged) => currentEntries.set(live<Entry>(merged)),
		groups: ENTRY_GROUPS
	},
	projection: {
		replica: replicaAt('budget:sync:projection'),
		sources: [projection],
		read: (): Projected[] => [
			...Object.values(projection.get().changed).map((change) => ({ id: change.id, change })),
			...projection.get().removed.map((id) => ({ id, removed: true as const }))
		],
		show: (merged) => {
			const list = live<Projected>(merged);
			projection.set({
				changed: Object.fromEntries(list.flatMap((item) => ('change' in item ? [[item.id, item.change]] : []))),
				removed: list.flatMap((item) => ('removed' in item ? [item.id] : []))
			} satisfies Projection);
		},
		groups: { change: 'change', removed: 'change' }
	}
} satisfies Record<string, Collection>;

type Name = keyof typeof COLLECTIONS;
const isName = (name: unknown): name is Name => typeof name === 'string' && Object.hasOwn(COLLECTIONS, name);

/** Records per message: a data channel takes messages up to about 256 KB. */
const BATCH = 25;

/** What devices send each other: some records of one collection. */
interface SyncMessage {
	sync: Name;
	records: Doc;
}

const isSyncMessage = (body: unknown): body is SyncMessage =>
	typeof body === 'object' && body !== null && 'sync' in body && isName(body.sync) && 'records' in body && typeof body.records === 'object' && body.records !== null;

/** Sends `doc` in batches, to one device or to all. */
function deliver(name: Name, doc: Doc, to?: string) {
	const ids = Object.keys(doc);
	for (let start = 0; start < ids.length; start += BATCH) {
		const body: SyncMessage = { sync: name, records: Object.fromEntries(ids.slice(start, start + BATCH).map((id) => [id, doc[id]!])) };
		if (to) send(to, body);
		else broadcast(body);
	}
}

/**
 * Stamps what changed in a collection since its last record and sends it to every connected device.
 * Data saved before this device first synced is stamped as older than any edit, so a real edit
 * anywhere wins over it.
 */
function recordChanges(name: Name) {
	if (joining.get()) return;
	const { replica, read, groups }: Collection = COLLECTIONS[name];
	const before = replica.get();
	const next = record(before, read(), groups, before.clock ? Date.now() : 0);
	if (next === before) return;
	replica.set(next);
	deliver(name, changes(next, before.clock));
}

/** Merges another device's records of one collection and shows the result. */
export function receive(name: Name, incoming: Doc) {
	const { replica, show }: Collection = COLLECTIONS[name];
	const before = replica.get();
	const next = merge(before, incoming);
	if (next !== before) {
		replica.set(next);
		show(next);
	}
	// A device that just joined has the household now; from here on its own edits count.
	if (joining.get() && name === 'members' && live(next).length) {
		joining.set(false);
		(Object.keys(COLLECTIONS) as Name[]).forEach(recordChanges);
	}
}

/**
 * Prepares a device that has nothing of its own yet (no entries, no projection, one member without
 * a PIN) to join a household: forgets what it recorded of its defaults and waits for the household.
 * Returns whether it did; a device with data of its own merges it with the household's instead.
 */
export function joinAsNew() {
	const [only, ...more] = members.get();
	const empty = !currentEntries.get().length && !Object.keys(projection.get().changed).length && !projection.get().removed.length;
	if (!empty || more.length || only?.pin) return false;
	for (const { replica } of Object.values(COLLECTIONS)) replica.set(emptyReplica(replica.get().device));
	joining.set(true);
	return true;
}

/** Records and sends this device's edits, merges other devices', and catches up every device that connects. */
export function startSync() {
	const names = Object.keys(COLLECTIONS) as Name[];
	const stops = names.flatMap((name) => COLLECTIONS[name].sources.map((source) => source.listen(() => recordChanges(name))));
	names.forEach(recordChanges);

	stops.push(
		onMessage((_, body) => {
			if (isSyncMessage(body)) receive(body.sync, body.records);
		})
	);

	let known = new Set<string>();
	stops.push(
		peers.subscribe((list) => {
			for (const { id } of list) if (!known.has(id)) for (const name of names) deliver(name, changes(COLLECTIONS[name].replica.get()), id);
			known = new Set(list.map(({ id }) => id));
		})
	);
	return () => stops.forEach((stop) => stop());
}
