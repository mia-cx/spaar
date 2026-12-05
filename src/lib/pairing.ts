import { persistentAtom } from '@nanostores/persistent';

/**
 * The household key this device belongs to, empty until it creates a household or joins one.
 * Only household devices hold it: the pair link carries it in its fragment, which browsers never
 * send to a server, and the signaling server only sees a hash of it.
 */
export const householdKey = persistentAtom<string>('budget:household-key', '');

const KEY_BYTES = 32;

const base64url = (bytes: ArrayBuffer | Uint8Array) =>
	btoa(Array.from(new Uint8Array(bytes), (byte) => String.fromCharCode(byte)).join(''))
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

const RELAY_INFO = encoder.encode('spaar relay');
const IV_BYTES = 12;

/** The key that encrypts messages relayed through the signaling server, derived from the household key. */
export async function relayKey(key: string) {
	const material = await crypto.subtle.importKey('raw', fromBase64url(key), 'HKDF', false, ['deriveKey']);
	return crypto.subtle.deriveKey(
		{ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: RELAY_INFO },
		material,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
}

/** A route as both ends name it, bound into every relayed message so the server can't redirect one or fake its sender. */
export const route = (from: string, to: string) => encoder.encode(`${from}>${to}`);

/** Encrypts `message` for the relay: base64url of a fresh IV followed by the AES-GCM ciphertext. */
export async function seal(relay: CryptoKey, message: unknown, along: BufferSource) {
	const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
	const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: along }, relay, encoder.encode(JSON.stringify(message)));
	return base64url(new Uint8Array([...iv, ...new Uint8Array(sealed)]));
}

/** Decrypts a relayed message, or returns undefined when it wasn't sealed with this household's key for this route. */
export async function unseal(relay: CryptoKey, box: string, along: BufferSource): Promise<unknown> {
	try {
		const bytes = fromBase64url(box);
		const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES), additionalData: along }, relay, bytes.slice(IV_BYTES));
		return JSON.parse(new TextDecoder().decode(plain));
	} catch {
		return undefined; // Forged, altered, misrouted or from another household.
	}
}

/** An emoji and its name, for screen readers and for reading it out to someone. */
export type Emoji = readonly [symbol: string, name: string];

/** Matrix's emoji for short authentication strings: 64 pictures chosen to be easy to tell apart and to name. */
const EMOJI: readonly Emoji[] = [
	['🐶', 'Dog'], ['🐱', 'Cat'], ['🦁', 'Lion'], ['🐎', 'Horse'], ['🦄', 'Unicorn'], ['🐷', 'Pig'], ['🐘', 'Elephant'], ['🐰', 'Rabbit'],
	['🐼', 'Panda'], ['🐓', 'Rooster'], ['🐧', 'Penguin'], ['🐢', 'Turtle'], ['🐟', 'Fish'], ['🐙', 'Octopus'], ['🦋', 'Butterfly'], ['🌷', 'Flower'],
	['🌳', 'Tree'], ['🌵', 'Cactus'], ['🍄', 'Mushroom'], ['🌏', 'Globe'], ['🌙', 'Moon'], ['☁️', 'Cloud'], ['🔥', 'Fire'], ['🍌', 'Banana'],
	['🍎', 'Apple'], ['🍓', 'Strawberry'], ['🌽', 'Corn'], ['🍕', 'Pizza'], ['🎂', 'Cake'], ['❤️', 'Heart'], ['😀', 'Smiley'], ['🤖', 'Robot'],
	['🎩', 'Hat'], ['👓', 'Glasses'], ['🔧', 'Spanner'], ['🎅', 'Santa'], ['👍', 'Thumbs up'], ['☂️', 'Umbrella'], ['⌛', 'Hourglass'], ['⏰', 'Clock'],
	['🎁', 'Gift'], ['💡', 'Light bulb'], ['📕', 'Book'], ['✏️', 'Pencil'], ['📎', 'Paperclip'], ['✂️', 'Scissors'], ['🔒', 'Lock'], ['🔑', 'Key'],
	['🔨', 'Hammer'], ['☎️', 'Telephone'], ['🏁', 'Flag'], ['🚂', 'Train'], ['🚲', 'Bicycle'], ['✈️', 'Aeroplane'], ['🚀', 'Rocket'], ['🏆', 'Trophy'],
	['⚽', 'Ball'], ['🎸', 'Guitar'], ['🎺', 'Trumpet'], ['🔔', 'Bell'], ['⚓', 'Anchor'], ['🎧', 'Headphones'], ['📁', 'Folder'], ['📌', 'Pin']
];
const EMOJI_SHOWN = 6;
const BITS_PER_EMOJI = 6;

/**
 * The emoji two devices compare to check that nobody sits between them. Both ends pass the same
 * parts in any order (for a direct connection: both certificate fingerprints), so they see the
 * same emoji; a device in the middle makes each end see a different connection, and so different emoji.
 */
export async function verificationEmoji(parts: readonly string[]): Promise<Emoji[]> {
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(['spaar verify', ...[...parts].sort()].join('\n'))));
	const bits = [...digest.slice(0, 5)].reduce((value, byte) => (value << 8n) | BigInt(byte), 0n);
	const spare = 40 - EMOJI_SHOWN * BITS_PER_EMOJI;
	return Array.from({ length: EMOJI_SHOWN }, (_, index) => {
		const shift = BigInt(spare + (EMOJI_SHOWN - 1 - index) * BITS_PER_EMOJI);
		return EMOJI[Number((bits >> shift) & 63n)]!;
	});
}
