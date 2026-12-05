/**
 * Backups of one member's own financial data: plain JSON, or encrypted with
 * a key derived from their PIN (PBKDF2-SHA-256, AES-256-GCM). The PIN never
 * leaves the browser, and the file holds only the salt, IV and ciphertext.
 */
import { currentEntries, type Entry, newEntry, type Projection, projectionFor, setProjectionFor } from './budget';

/** Kept from before the app was called Spaar, so earlier exports still import. */
export const BACKUP_FORMAT = 'household-budget-backup';
const VERSION = 1;
/** Deliberately slow: each guess at a short PIN costs about a second, which is all that protects a file of a 4-digit PIN. */
const ITERATIONS = 1_000_000;

export interface Backup {
	format: typeof BACKUP_FORMAT;
	version: number;
	exportedAt: string;
	member: { name: string };
	currency: string;
	entries: Entry[];
	/** The member's projected changes: entries they change or add, and ids of theirs they remove. Older backups have none. */
	projection?: Projection;
}

export interface EncryptedBackup {
	format: typeof BACKUP_FORMAT;
	version: number;
	encrypted: { kdf: 'PBKDF2-SHA-256'; iterations: number; salt: string; cipher: 'AES-256-GCM'; iv: string; data: string };
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

async function keyFrom(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
	const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
	return crypto.subtle.deriveKey(
		{ name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
		material,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
}

/** `owner`'s own entries as a backup, today's and their projected changes, shares included. */
export const backupOf = (owner: string, name: string, currency: string): Backup => ({
	format: BACKUP_FORMAT,
	version: VERSION,
	exportedAt: new Date().toISOString(),
	member: { name },
	currency,
	entries: currentEntries.get().filter((entry) => entry.owner === owner),
	projection: projectionFor(owner)
});

export async function encrypt(backup: Backup, pin: string): Promise<EncryptedBackup> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const key = await keyFrom(pin, salt, ITERATIONS);
	const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(backup)));
	return {
		format: BACKUP_FORMAT,
		version: VERSION,
		encrypted: { kdf: 'PBKDF2-SHA-256', iterations: ITERATIONS, salt: toBase64(salt), cipher: 'AES-256-GCM', iv: toBase64(iv), data: toBase64(new Uint8Array(data)) }
	};
}

/** The backup inside an encrypted file, or undefined when the PIN is wrong. */
export async function decrypt(file: EncryptedBackup, pin: string): Promise<Backup | undefined> {
	const { salt, iv, data, iterations } = file.encrypted;
	try {
		const key = await keyFrom(pin, new Uint8Array(fromBase64(salt)), iterations);
		const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(fromBase64(iv)) }, key, new Uint8Array(fromBase64(data)));
		return JSON.parse(new TextDecoder().decode(plain));
	} catch {
		return undefined;
	}
}

/** Reads a backup file's text: plain, encrypted, or a message saying what is wrong with it. */
export function readBackup(text: string): Backup | EncryptedBackup | string {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return 'This file is not JSON. Choose a file exported from Spaar.';
	}
	if (typeof parsed !== 'object' || parsed === null || (parsed as Backup).format !== BACKUP_FORMAT)
		return 'This file is not a Spaar export.';
	if ((parsed as Backup).version > VERSION) return 'This export is from a newer version of the app. Update the app, then import again.';
	return parsed as Backup | EncryptedBackup;
}

export const isEncrypted = (file: Backup | EncryptedBackup): file is EncryptedBackup => 'encrypted' in file;

/**
 * Adds a backup's entries to `owner`: entries already here (same id, same
 * owner) are replaced; ids another member uses get a new id. Returns how many
 * entries it imported.
 */
export function restore(backup: Backup, owner: string): number {
	const current = currentEntries.get();
	const byId = new Map(current.map((entry) => [entry.id, entry]));
	const incoming = backup.entries.map((entry) => {
		const clash = byId.get(entry.id);
		return { ...newEntry({ owner }), ...entry, owner, id: clash && clash.owner !== owner ? crypto.randomUUID() : entry.id };
	});
	const replaced = new Set(incoming.map((entry) => entry.id));
	currentEntries.set([...current.filter((entry) => !replaced.has(entry.id)), ...incoming]);
	if (backup.projection) {
		// Ids kept above stay; an id that clashed with another member's entry got a new one, which the projection follows.
		const renamed = new Map(backup.entries.map((entry, index) => [entry.id, incoming[index].id]));
		const own = new Set(currentEntries.get().filter((entry) => entry.owner === owner).map((entry) => entry.id));
		setProjectionFor(owner, {
			changed: Object.fromEntries(
				Object.values(backup.projection.changed).map((entry) => {
					const id = renamed.get(entry.id) ?? (byId.get(entry.id) && byId.get(entry.id)!.owner !== owner ? crypto.randomUUID() : entry.id);
					return [id, { ...newEntry({ owner }), ...entry, owner, id }];
				})
			),
			removed: backup.projection.removed.map((id) => renamed.get(id) ?? id).filter((id) => own.has(id))
		});
	}
	return incoming.length;
}

/** Saves `file` through the browser's download. */
export function saveFile(name: string, file: Blob) {
	const url = URL.createObjectURL(file);
	const link = Object.assign(document.createElement('a'), { href: url, download: name });
	link.click();
	URL.revokeObjectURL(url);
}

/** Saves `content` as a JSON file. */
export const download = (name: string, content: unknown) =>
	saveFile(name, new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }));

/** A dated file name for `name`'s export, like spaar-mia-2026-12-05-encrypted.json. */
export const backupFileName = (name: string, encrypted = false) =>
	`spaar-${(name || 'me').toLowerCase().replace(/\W+/g, '-')}-${new Date().toISOString().slice(0, 10)}${encrypted ? '-encrypted' : ''}.json`;
