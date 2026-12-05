import { describe, expect, it } from 'vitest';
import { isHouseholdKey, newHouseholdKey, newNonce, prove, relayKey, roomOf, route, seal, unseal, verificationEmoji, verify } from './pairing';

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

	// Proves: a message relayed through the signaling server opens only for a device with the
	// household key, on the route it was sealed for: the server can't read it, redirect it to
	// another device, pretend it came from someone else, or alter it.
	it.each([
		{ why: 'the household, on its route', key: 'same', opened: route('a', 'b'), readable: true },
		{ why: 'another household', key: 'new', opened: route('a', 'b'), readable: false },
		{ why: 'redirected to another device', key: 'same', opened: route('a', 'c'), readable: false },
		{ why: 'claiming another sender', key: 'same', opened: route('c', 'b'), readable: false }
	])('relayed message read by $why', async ({ key, opened, readable }) => {
		const household = newHouseholdKey();
		const box = await seal(await relayKey(household), { type: 'data', body: 'rent' }, route('a', 'b'));

		const read = await unseal(await relayKey(key === 'same' ? household : newHouseholdKey()), box, opened);

		expect(read).toEqual(readable ? { type: 'data', body: 'rent' } : undefined);
		expect(box).not.toContain('rent');
	});

	// Proves: a whole budget fits through the relay, and a box altered on the way is refused.
	it('relays a large message intact and refuses an altered one', async () => {
		const relay = await relayKey(newHouseholdKey());
		const budget = { type: 'data', body: 'x'.repeat(300_000) };
		const box = await seal(relay, budget, route('a', 'b'));
		const altered = box.slice(0, 40) + (box[40] === 'A' ? 'B' : 'A') + box.slice(41);

		expect(await unseal(relay, box, route('a', 'b'))).toEqual(budget);
		expect(await unseal(relay, altered, route('a', 'b'))).toBeUndefined();
	});

	// Proves: both ends of one connection show the same emoji, and a device relaying the connection
	// through itself makes the two ends show different ones.
	it.each([
		{ why: 'both ends of one connection', near: ['sha-256 AA:BB', 'sha-256 CC:DD'], far: ['sha-256 CC:DD', 'sha-256 AA:BB'], same: true },
		{ why: 'a connection through a third party', near: ['sha-256 AA:BB', 'sha-256 EE:FF'], far: ['sha-256 99:88', 'sha-256 CC:DD'], same: false }
	])('emoji for $why', async ({ near, far, same }) => {
		const here = await verificationEmoji(near);
		const there = await verificationEmoji(far);

		expect(here).toHaveLength(6);
		expect(here.join() === there.join()).toBe(same);
	});
});
