import { persistentAtom } from '@nanostores/persistent';
import { computed } from 'nanostores';
import { categoryOf, type Entry, entries, newEntry, spread, totalsByCategory } from './budget';

export interface Member {
	id: string;
	name: string;
}

const json = { encode: JSON.stringify, decode: JSON.parse };

export const members = persistentAtom<Member[]>('budget:members', [], json);

/** The member using the app on this device. */
export const me = persistentAtom<string>('budget:me', '');

export function addMember(name: string): Member {
	const member = { id: crypto.randomUUID(), name };
	members.set([...members.get(), member]);
	return member;
}

export const renameMember = (id: string, name: string) =>
	members.set(members.get().map((member) => (member.id === id ? { ...member, name } : member)));

/** Removes a member who owns no entries. */
export function removeMember(id: string) {
	if (entries.get().some((entry) => entry.owner === id)) return;
	members.set(members.get().filter((member) => member.id !== id));
	if (me.get() === id) me.set(members.get()[0]?.id ?? '');
}

export const findMember = (name: string) =>
	members.get().find((member) => member.name.trim().toLowerCase() === name.trim().toLowerCase());

/** Makes sure someone is using the app and every entry has a known owner. Run once at start. */
export function ensureHousehold() {
	if (!members.get().length) me.set(addMember('Me').id);
	if (!members.get().some((member) => member.id === me.get())) me.set(members.get()[0].id);
	const known = new Set(members.get().map((member) => member.id));
	if (entries.get().every((entry) => known.has(entry.owner))) return;
	entries.set(entries.get().map((entry) => (known.has(entry.owner) ? entry : { ...entry, owner: me.get() })));
}

/** Members see, and may correct, their own entries and every shared entry. */
export const canEdit = (entry: Entry, viewer: string) => entry.owner === viewer || entry.visibility === 'shared';

const AGGREGATE = 'private:';

/** True for the stand-in entry that carries a member's private total. */
export const isAggregate = (entry: Entry) => entry.id.startsWith(AGGREGATE);

/**
 * What `viewer` sees of the household: their own and all shared entries in
 * full, and other members' private entries only as one total per member and
 * label. Each total is spread over every day of the year, so neither the size
 * nor the date of a single private payment shows in any view.
 */
export function visibleTo(list: readonly Entry[], viewer: string): Entry[] {
	const visible: Entry[] = [];
	const folded = new Map<string, Entry>();
	for (const entry of list) {
		if (canEdit(entry, viewer)) {
			visible.push(entry);
			continue;
		}
		if (!entry.amount) continue;
		const label =
			entry.visibility === 'category' ? categoryOf(entry) : entry.visibility === 'personal' ? 'Personal' : 'Household';
		const id = `${AGGREGATE}${entry.owner}:${label}:${entry.amount > 0 ? 'in' : 'out'}`;
		const total =
			folded.get(id) ??
			newEntry({ owner: entry.owner, visibility: entry.visibility, category: label, unit: 'day', date: '2000-01-01' });
		folded.set(id, { ...total, id, amount: total.amount + spread(entry, 'day') });
	}
	return [...visible, ...folded.values()];
}

export const visibleEntries = computed([entries, me], visibleTo);

/** Entries the current member added; the entries page lists only these. */
export const myEntries = computed([entries, me], (list, viewer) => list.filter((entry) => entry.owner === viewer));

export const totals = computed(visibleEntries, totalsByCategory);

/** Categories in first-use order, for suggestions while typing. */
export const categories = computed(visibleEntries, (list) => [
	...new Set(list.filter((entry) => !isAggregate(entry)).map((entry) => entry.category.trim()).filter(Boolean))
]);

export const memberNames = computed(members, (list) => new Map(list.map((member) => [member.id, member.name])));
