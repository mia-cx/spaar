/**
 * Member PINs, after Maal's profile PIN: a casual lock for a shared device,
 * like a streaming-app profile PIN. Only a salted PBKDF2 verifier is stored,
 * never the PIN. It keeps housemates out of each other's entries through the
 * app; it does not encrypt anything.
 */

export const PIN_PATTERN = /^\d{4,8}$/;
const ITERATIONS = 310_000;

export interface PinLock {
	salt: string;
	verifier: string;
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>) {
	const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
	const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256);
	return toBase64(new Uint8Array(bits));
}

/** A new lock for `pin`, which must match PIN_PATTERN. */
export async function createPinLock(pin: string): Promise<PinLock> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	return { salt: toBase64(salt), verifier: await derive(pin, salt) };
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
