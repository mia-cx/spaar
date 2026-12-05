import { persistentAtom } from '@nanostores/persistent';
import { computed } from 'nanostores';
import { categoryOf, type Entry, entries, newEntry, spread, totalsByCategory } from './budget';
import { checkPin, createPinLock, type PinLock } from './pin';

export interface Member {
	id: string;
	name: string;
	/** Set when the member protects themselves with a PIN. */
	pin?: PinLock;
}

const json = { encode: JSON.stringify, decode: JSON.parse };

export const members = persistentAtom<Member[]>('budget:members', [], json);

/** The member using the app on this device. */
export const me = persistentAtom<string>('budget:me', '');

/** True while the current member sits behind their PIN: the app shows only the lock screen. */
export const locked = persistentAtom<boolean>('budget:locked', false, json);

const memberById = (id: string) => members.get().find((member) => member.id === id);

export function addMember(name: string): Member {
	const member = { id: crypto.randomUUID(), name };
	members.set([...members.get(), member]);
	return member;
}

const updateMember = (id: string, fields: Partial<Member>) =>
	members.set(members.get().map((member) => (member.id === id ? { ...member, ...fields } : member)));

export const renameMember = (id: string, name: string) => updateMember(id, { name });

/**
 * Makes `id` the current member. A member with a PIN opens only with it;
 * returns false when the PIN is missing or wrong.
 */
export async function switchMember(id: string, pin = ''): Promise<boolean> {
	const member = memberById(id);
	if (!member) return false;
	if (member.pin && !(id === me.get() && !locked.get()) && !(await checkPin(member.pin, pin))) return false;
	me.set(id);
	locked.set(false);
	return true;
}

/** Puts the current member behind their PIN until someone enters it or switches to another member. */
export const lock = () => locked.set(Boolean(memberById(me.get())?.pin));

/** Sets, changes (`pin`) or removes (`undefined`) the current member's PIN; an existing PIN must be confirmed. */
export async function setPin(pin: string | undefined, currentPin = ''): Promise<boolean> {
	const member = memberById(me.get());
	if (!member) return false;
	if (member.pin && !(await checkPin(member.pin, currentPin))) return false;
	updateMember(member.id, { pin: pin === undefined ? undefined : await createPinLock(pin) });
	return true;
}

/** Shows `id` as the current member, behind their PIN when they have one. */
function openAs(id: string) {
	me.set(id);
	locked.set(Boolean(memberById(id)?.pin));
}

/** Removes a member who owns no entries. */
export function removeMember(id: string) {
	if (entries.get().some((entry) => entry.owner === id)) return;
	members.set(members.get().filter((member) => member.id !== id));
	if (me.get() === id && members.get().length) openAs(members.get()[0].id);
}

export const findMember = (name: string) =>
	members.get().find((member) => member.name.trim().toLowerCase() === name.trim().toLowerCase());

/** Makes sure someone is using the app and every entry has a known owner. Run once at start. */
export function ensureHousehold() {
	if (!members.get().length) me.set(addMember('Me').id);
	if (!memberById(me.get())) openAs(members.get()[0].id);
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

/** What the current member sees; nothing while they are locked. */
export const visibleEntries = computed([entries, me, locked], (list, viewer, isLocked) =>
	isLocked ? [] : visibleTo(list, viewer)
);

/** Entries the current member added; the entries page lists only these. */
export const myEntries = computed([entries, me, locked], (list, viewer, isLocked) =>
	isLocked ? [] : list.filter((entry) => entry.owner === viewer)
);

export const totals = computed(visibleEntries, totalsByCategory);

/** Categories in first-use order, for suggestions while typing. */
export const categories = computed(visibleEntries, (list) => [
	...new Set(list.filter((entry) => !isAggregate(entry)).map((entry) => entry.category.trim()).filter(Boolean))
]);

export const memberNames = computed(members, (list) => new Map(list.map((member) => [member.id, member.name])));
