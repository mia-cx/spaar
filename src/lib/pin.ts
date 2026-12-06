/**
 * Member PINs, after Maal's profile PIN: a casual lock for a shared device,
 * like a streaming-app profile PIN. Only a salted PBKDF2 verifier is stored,
 * never the PIN. It keeps housemates out of each other's entries through the
 * app. It also carries the member's key, sealed with the PIN: a device that
 * learns the PIN once can open it, and only devices holding a member's key
 * receive their private entries in full (see replica.ts). A short PIN is only
 * as strong as its digits against someone who copies the data and guesses.
 */

export const PIN_PATTERN = /^\d{4,8}$/;
const ITERATIONS = 310_000;

export interface PinLock {
	salt: string;
	verifier: string;
	/** The member's key, AES-GCM sealed under a key derived from the PIN: base64 of IV and ciphertext. */
	key?: string;
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>) {
	const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
	const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256);
	return toBase64(new Uint8Array(bits));
}

/** The key that seals the member key: from the PIN like the verifier, but over a different salt. */
async function sealingKey(pin: string, salt: Uint8Array<ArrayBuffer>) {
	const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
	const keySalt = new Uint8Array([...salt, ...new TextEncoder().encode('member key')]);
	return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: keySalt, iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, [
		'encrypt',
		'decrypt'
	]);
}

const IV_BYTES = 12;

/** A new lock for `pin`, which must match PIN_PATTERN, carrying `memberKey` sealed with it when given. */
export async function createPinLock(pin: string, memberKey?: string): Promise<PinLock> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const lock: PinLock = { salt: toBase64(salt), verifier: await derive(pin, salt) };
	if (!memberKey) return lock;
	const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
	const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealingKey(pin, salt), new TextEncoder().encode(memberKey));
	return { ...lock, key: toBase64(new Uint8Array([...iv, ...new Uint8Array(sealed)])) };
}

/** The member key inside `lock`, opened with the right `pin`; undefined for a wrong PIN or a lock without one. */
export async function openMemberKey(lock: PinLock, pin: string): Promise<string | undefined> {
	if (!lock.key || !(await checkPin(lock, pin))) return undefined;
	const bytes = fromBase64(lock.key);
	const key = await sealingKey(pin, new Uint8Array(fromBase64(lock.salt)));
	const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(bytes.slice(0, IV_BYTES)) }, key, new Uint8Array(bytes.slice(IV_BYTES)));
	return new TextDecoder().decode(plain);
}

/** Whether `pin` opens `lock`, compared in constant time. */
export async function checkPin(lock: PinLock, pin: string): Promise<boolean> {
	if (!PIN_PATTERN.test(pin)) return false;
	const candidate = await derive(pin, new Uint8Array(fromBase64(lock.salt)));
	if (candidate.length !== lock.verifier.length) return false;
	let difference = 0;
	for (let index = 0; index < candidate.length; index++) difference |= candidate.charCodeAt(index) ^ lock.verifier.charCodeAt(index);
	return difference === 0;
}
