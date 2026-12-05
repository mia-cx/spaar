import { persistentAtom } from '@nanostores/persistent';

/**
 * The household key this device belongs to, empty until it creates a household or joins one.
 * Only household devices hold it: the pair link carries it in its fragment, which browsers never
 * send to a server, and the signaling server only sees a hash of it.
 */
export const householdKey = persistentAtom<string>('budget:household-key', '');

const KEY_BYTES = 32;

const base64url = (bytes: ArrayBuffer | Uint8Array) =>
	btoa(String.fromCharCode(...new Uint8Array(bytes)))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/, '');

const fromBase64url = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));

/** A new random household key. */
export const newHouseholdKey = () => base64url(crypto.getRandomValues(new Uint8Array(KEY_BYTES)));

/** Whether `text` has the shape of a household key, to reject broken pair links. */
export const isHouseholdKey = (text: string) => /^[A-Za-z0-9_-]{43}$/.test(text);

/** The link another device opens to join: this app's address with the key in the fragment. */
export const pairLink = (key: string, origin: string) => `${origin}/pair#${key}`;

/** The signaling room of a household: the SHA-256 of its key, in hex. The key can't be read back from it. */
export async function roomOf(key: string) {
	const digest = await crypto.subtle.digest('SHA-256', fromBase64url(key));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const hmacKey = (key: string) =>
	crypto.subtle.importKey('raw', fromBase64url(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

const encoder = new TextEncoder();

/**
 * Proof that this device holds the household key, answering a peer's random `nonce`. It also
 * covers both ends' DTLS certificate fingerprints, so a server that relayed the connection
 * through itself can't pass the proof along: each side would see different fingerprints.
 */
export async function prove(key: string, nonce: string, fingerprints: readonly string[]) {
	const message = encoder.encode([nonce, ...[...fingerprints].sort()].join('\n'));
	return base64url(await crypto.subtle.sign('HMAC', await hmacKey(key), message));
}

/** Whether `proof` answers `nonce` for this household key over the connection with these fingerprints. */
export async function verify(key: string, nonce: string, fingerprints: readonly string[], proof: string) {
	const message = encoder.encode([nonce, ...[...fingerprints].sort()].join('\n'));
	try {
		return await crypto.subtle.verify('HMAC', await hmacKey(key), fromBase64url(proof), message);
	} catch {
		return false; // A proof that isn't base64url is no proof.
	}
}

/** A random challenge for a peer to answer. */
export const newNonce = () => base64url(crypto.getRandomValues(new Uint8Array(16)));
