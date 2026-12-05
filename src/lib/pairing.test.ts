import { describe, expect, it } from 'vitest';
import { isHouseholdKey, newHouseholdKey, newNonce, prove, roomOf, verify } from './pairing';

const connection = ['sha-256 AA:BB', 'sha-256 CC:DD'];

describe('pairing', () => {
	// Proves: a device that holds the household key is let in over the connection it proved itself
	// on, and a device is refused when it has another key, replays an old answer, or sits behind a
	// server that relays the connection through itself.
	it.each([
		{ why: 'the same key over the same connection', other: 'same', nonce: 'same', seen: connection, accepted: true },
		{ why: 'the same connection seen from the other end', other: 'same', nonce: 'same', seen: [...connection].reverse(), accepted: true },
		{ why: 'another household key', other: 'new', nonce: 'same', seen: connection, accepted: false },
		{ why: 'an answer to an earlier challenge', other: 'same', nonce: 'new', seen: connection, accepted: false },
		{ why: 'a connection relayed through a third party', other: 'same', nonce: 'same', seen: ['sha-256 AA:BB', 'sha-256 EE:FF'], accepted: false }
	])('$why', async ({ other, nonce, seen, accepted }) => {
		const key = newHouseholdKey();
		const challenge = newNonce();
		const proof = await prove(other === 'same' ? key : newHouseholdKey(), nonce === 'same' ? challenge : newNonce(), seen);

		expect(await verify(key, challenge, connection, proof)).toBe(accepted);
	});

	// Proves: garbage instead of a proof is refused rather than crashing the connection.
	it('refuses a proof that is not one', async () => {
		expect(await verify(newHouseholdKey(), newNonce(), connection, '%%%')).toBe(false);
	});

	// Proves: every device with the key meets in the same room, and the room name gives the key away to no one.
	it('names the room after the key without revealing it', async () => {
		const key = newHouseholdKey();
		const room = await roomOf(key);

		expect(isHouseholdKey(key)).toBe(true);
		expect(await roomOf(key)).toBe(room);
		expect(await roomOf(newHouseholdKey())).not.toBe(room);
		expect(room).toMatch(/^[0-9a-f]{64}$/);
		expect(room).not.toContain(key);
	});
});
