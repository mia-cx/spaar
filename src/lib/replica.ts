/**
 * Syncs this device's budget with the household's other connected devices: today's entries, the
 * projection, members (with their PIN locks) and household settings. Each is a collection with its
 * own replica (see sync.ts). Every change to a collection's stores, from any source (the table,
 * dialogs, WebMCP tools, imports), is stamped as this device's edit and sent to every connected
 * device; a device that connects gets everything. What arrives is merged and shown.
 *
 * Private entries of a member with a PIN go in full only to devices that prove they hold the
 * member's key (see `memberKeys` in household.ts); every other device gets the record's deletion
 * instead, and the member's private totals (`privateTotals`) so its budget still adds up. Devices
 * announce which member keys they hold when they connect and whenever that changes, and nothing
 * else is sent to a device before its announcement.
 *
 * Use: `startSync()` once while the app runs (returns the function that stops it).
 */
import { persistentAtom } from '@nanostores/persistent';
import type { ReadableAtom, WritableAtom } from 'nanostores';
import { currentEntries, ENTRY_GROUPS, type Entry, type Environment, project, projection, type Projection } from './budget';
import {
	adoptMembers,
	holds,
	householdSettings,
	keyed,
	type Member,
	memberKeys,
	members,
	type PrivateTotal,
	privateTotals,
	receivedTotals
} from './household';
import { prove, verify } from './pairing';
import { onMessage, peers, self, send } from './peer';
import { changes, DELETED, type Doc, emptyReplica, type Groups, live, merge, type Replica, record, type Slot } from './sync';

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
	/** Records this device keeps without their contents, which it must neither show nor treat as deleted. */
	withheld?: (record: Record<string, Slot>) => boolean;
}

const replicaAt = (key: string) => persistentAtom<Replica>(key, emptyReplica(crypto.randomUUID()), json);

/** The household settings travel as one record. */
const HOUSEHOLD = 'household';
/** A projected entry is changed (the whole projected entry) or removed; both are one conflict group. */
type Projected = { id: string; change: Entry } | { id: string; removed: true };

/** The owner and visibility of the entry a record holds, as the group that names them has it. */
type Owned = Pick<Partial<Entry>, 'owner' | 'visibility'>;
const ownedEntry = (record: Record<string, Slot>) => record.sharing?.value as Owned | undefined;
const ownedProjection = (record: Record<string, Slot>) => record.change?.value.change as (Owned & { id?: string }) | undefined;

/** The keyed member whose private entry this is, when it is one: such entries reach only devices holding the member's key. */
function guardian(entry: Owned | undefined): Member | undefined {
	if (!entry?.owner || !entry.visibility || entry.visibility === 'shared') return undefined;
	const member = members.get().find(({ id }) => id === entry.owner);
	return member && keyed(member) ? member : undefined;
}

/** Whether this device must not have the entry's contents: a keyed member's private entry whose key it lacks. */
function lacksKey(entry: Owned | undefined) {
	const member = guardian(entry);
	return Boolean(member && !holds(member));
}

/**
 * A record of a private entry without its contents: for today's entries only the group naming its
 * owner and visibility (and whether it was deleted), for the projection a stand-in with just those.
 * Devices without the owner's key get and keep only this.
 */
function stripped(name: 'entries' | 'projection', record: Record<string, Slot>): Record<string, Slot> {
	if (name === 'entries') return Object.fromEntries(Object.entries(record).filter(([group]) => group === 'sharing' || group === DELETED));
	const { owner, visibility } = ownedProjection(record) ?? {};
	return { ...record, change: { stamp: record.change!.stamp, value: { change: { owner, visibility } } } };
}

/** Whether a record is a stripped one: today's entries always have a `what` group, projected entries an id. */
const isStripped = (name: 'entries' | 'projection', record: Record<string, Slot>) =>
	name === 'entries' ? !record.what : !ownedProjection(record)?.id && Boolean(record.change);

/**
 * Keeps a replica to what this device may hold: strips the contents of private entries whose key
 * it lacks, and drops stripped records whose key it has since gained, so their full contents can
 * arrive. Returns the same replica when nothing changes.
 */
function guard(name: 'entries' | 'projection', replica: Replica): Replica {
	const owned = name === 'entries' ? ownedEntry : ownedProjection;
	let records: Doc | undefined;
	for (const [id, record] of Object.entries(replica.records)) {
		if (lacksKey(owned(record))) {
			if (isStripped(name, record)) continue;
			(records ??= { ...replica.records })[id] = stripped(name, record);
		} else if (isStripped(name, record)) {
			records ??= { ...replica.records };
			delete records[id];
		}
	}
	return records ? { ...replica, records } : replica;
}

const totalsReplica = replicaAt('budget:sync:totals');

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
		show: (merged) => currentEntries.set(live<Entry>(merged).filter((entry) => !lacksKey(entry))),
		groups: ENTRY_GROUPS,
		withheld: (record) => lacksKey(ownedEntry(record))
	},
	projection: {
		replica: replicaAt('budget:sync:projection'),
		sources: [projection],
		read: (): Projected[] => [
			...Object.values(projection.get().changed).map((change) => ({ id: change.id, change })),
			...projection.get().removed.map((id) => ({ id, removed: true as const }))
		],
		show: (merged) => {
			const list = live<Projected>(merged).filter((item) => !('change' in item && lacksKey(item.change)));
			projection.set({
				changed: Object.fromEntries(list.flatMap((item) => ('change' in item ? [[item.id, item.change]] : []))),
				removed: list.flatMap((item) => ('removed' in item ? [item.id] : []))
			} satisfies Projection);
		},
		groups: { change: 'change', removed: 'change' },
		withheld: (record) => lacksKey(ownedProjection(record))
	},
	totals: {
		replica: totalsReplica,
		sources: [currentEntries, projection, members, memberKeys],
		// This device folds the private entries of keyed members it holds; other members' totals stay as received.
		read: () => {
			const own = new Set(members.get().filter((member) => keyed(member) && holds(member)).map((member) => member.id));
			const folded = (budget: Environment, list: readonly Entry[]): PrivateTotal[] =>
				privateTotals(list, own).map((total) => ({ ...total, id: `${budget}:${total.id}`, budget }));
			return [
				...folded('current', currentEntries.get()),
				...folded('projected', project(currentEntries.get(), projection.get())),
				...live<PrivateTotal>(totalsReplica.get()).filter((total) => !own.has(total.owner))
			];
		},
		show: (merged) => receivedTotals.set(live<PrivateTotal>(merged)),
		groups: {}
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

/** Per connected device, the members whose keys it proved it holds. A device is sent nothing until it has announced them. */
const proven = new Map<string, Set<string>>();

/**
 * What `peer` may receive of `doc`. A keyed member's private entry goes in full only to a device
 * that proved their key, and stripped to everyone else, so a copy from when it was shared loses its
 * contents there too. Only a device holding the key speaks for those entries at all.
 */
function forPeer(name: Name, doc: Doc, peer: string): Doc {
	if (name !== 'entries' && name !== 'projection') return doc;
	const owned = name === 'entries' ? ownedEntry : ownedProjection;
	const allowed = proven.get(peer) ?? new Set<string>();
	const out: Doc = {};
	for (const [id, record] of Object.entries(doc)) {
		const member = guardian(owned(record));
		if (!member) out[id] = record;
		else if (holds(member)) out[id] = allowed.has(member.id) ? record : stripped(name, record);
	}
	return out;
}

/** Sends `doc` in batches, as each device may see it, to one device or to every device that announced its keys. */
function deliver(name: Name, doc: Doc, to?: string) {
	for (const peer of to ? [to] : [...proven.keys()]) {
		if (!proven.has(peer)) continue;
		const visible = forPeer(name, doc, peer);
		const ids = Object.keys(visible);
		for (let start = 0; start < ids.length; start += BATCH)
			send(peer, { sync: name, records: Object.fromEntries(ids.slice(start, start + BATCH).map((id) => [id, visible[id]!])) } satisfies SyncMessage);
	}
}

/** What a device says to announce the member keys it holds: per member, a proof for this route only. */
interface HoldsMessage {
	holds: Record<string, string>;
}
const isHoldsMessage = (body: unknown): body is HoldsMessage =>
	typeof body === 'object' && body !== null && 'holds' in body && typeof body.holds === 'object' && body.holds !== null;

async function announce(peer: string) {
	const keys = Object.entries(memberKeys.get());
	const proofs = await Promise.all(keys.map(async ([member, key]) => [member, await prove(key, `${self}>${peer}`, [])] as const));
	send(peer, { holds: Object.fromEntries(proofs) } satisfies HoldsMessage);
}

/** Checks a device's announcement against the keys this device holds, then sends it everything it may see. */
async function onHolds(peer: string, { holds: proofs }: HoldsMessage) {
	const keys = memberKeys.get();
	const checked = await Promise.all(
		Object.entries(proofs).map(async ([member, proof]) =>
			keys[member] && typeof proof === 'string' && (await verify(keys[member], `${peer}>${self}`, [], proof)) ? member : undefined
		)
	);
	proven.set(peer, new Set(checked.filter((member) => member !== undefined)));
	for (const name of Object.keys(COLLECTIONS) as Name[]) deliver(name, changes(COLLECTIONS[name].replica.get()), peer);
}

/**
 * Stamps what changed in a collection since its last record and sends it to every connected device.
 * Data saved before this device first synced is stamped as older than any edit, so a real edit
 * anywhere wins over it.
 */
function recordChanges(name: Name) {
	if (joining.get()) return;
	const { replica, read, groups, withheld }: Collection = COLLECTIONS[name];
	const before = replica.get();
	const next = record(before, read(), groups, before.clock ? Date.now() : 0, withheld);
	if (next === before) return;
	replica.set(next);
	deliver(name, changes(next, before.clock));
}

/** Merges another device's records of one collection and shows the result. */
export function receive(name: Name, incoming: Doc) {
	const { replica, show }: Collection = COLLECTIONS[name];
	const before = replica.get();
	const merged = merge(before, incoming);
	const next = name === 'entries' || name === 'projection' ? guard(name, merged) : merged;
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
		onMessage((from, body) => {
			if (isSyncMessage(body) && proven.has(from)) receive(body.sync, body.records);
			else if (isHoldsMessage(body)) void onHolds(from, body);
		})
	);

	// Every device that connects learns which member keys this one holds; so does every device
	// already connected when that changes.
	let known = new Set<string>();
	// Which members' private entries are kept from devices without their key; when that changes, so does what each device may hold.
	const guardedMembers = () => members.get().filter(keyed).map(({ id }) => id).sort().join();
	let guarded = guardedMembers();
	stops.push(
		peers.subscribe((list) => {
			for (const { id } of list) if (!known.has(id)) void announce(id);
			for (const id of known) if (!list.some((peer) => peer.id === id)) proven.delete(id);
			known = new Set(list.map(({ id }) => id));
		}),
		// Announcing again makes every device resend what this one may now see.
		memberKeys.listen(() => known.forEach((id) => void announce(id))),
		members.listen(() => {
			const now = guardedMembers();
			if (now !== guarded) known.forEach((id) => void announce(id));
			guarded = now;
		}),
		// A member who gets a PIN elsewhere takes their private entries off this device; a key gained here lets them in.
		...[members, memberKeys].map((store) =>
			store.listen(() => {
				for (const name of ['entries', 'projection'] as const) {
					const { replica, show } = COLLECTIONS[name];
					const next = guard(name, replica.get());
					if (next === replica.get()) continue;
					replica.set(next);
					show(next);
				}
			})
		)
	);
	return () => stops.forEach((stop) => stop());
}
