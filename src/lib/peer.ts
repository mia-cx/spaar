/**
 * Connections between a household's devices. Every device that joins connects to every other one
 * present (a full mesh), directly over WebRTC data channels, which are encrypted end to end. A peer
 * counts as connected once it has proved it holds the household key over that very connection
 * (see `prove` in pairing.ts).
 *
 * When two devices can't connect directly (a browser without WebRTC, one that blocks direct
 * connections, or a network that does), they talk through the signaling server instead, each
 * message sealed with a key derived from the household key, so the server forwards ciphertext only.
 * A relayed peer moves to a direct connection as soon as one opens.
 *
 * Use: `join(key)` while the app runs (returns the function that leaves), read `peers` for who is
 * connected, `send` or `broadcast` a JSON-serialisable message, and `onMessage` to receive them.
 * Callers don't need to know whether a peer is direct or relayed.
 */
import { atom } from 'nanostores';
import { type Emoji, newNonce, prove, relayKey, roomOf, route, seal, unseal, verificationEmoji, verify } from './pairing';

/** A connected device: its id for this session, what kind of device it is, and how it is reached. */
export interface Peer {
	id: string;
	label: string;
	via: 'direct' | 'relay';
	/** The emoji to compare with the other device; they match unless someone sits between the two. */
	emoji: Emoji[];
}

/** Devices connected right now, each proven to hold the household key. */
export const peers = atom<Peer[]>([]);

/** Whether this device reaches the signaling server, which it needs to find other devices. */
export const signaling = atom<'off' | 'connecting' | 'on'>('off');

/** Signaling lives on the app's own domain, so every deployment (and the dev server's proxy) brings its own. */
const signalUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/signal`;
const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const RECONNECT_MS = 3_000;
/** How long a direct connection gets to open before the devices fall back to the relay. */
const DIRECT_GRACE_MS = 8_000;

/** This device for this session; peers know it by this id. */
export const self = crypto.randomUUID();

type Listener = (from: string, body: unknown) => void;
const listeners = new Set<Listener>();

/** Calls `listener` with every message a connected device sends. Returns the function that stops it. */
export function onMessage(listener: Listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

interface Link {
	connection: RTCPeerConnection;
	channel?: RTCDataChannel;
	/** The challenge this device sent the peer. */
	nonce: string;
	/** Set once the peer proved the household key over this connection. */
	trusted: boolean;
	/** From both ends' certificate fingerprints, once trusted. */
	emoji?: Emoji[];
	/**
	 * Messages are handled one at a time, in order: checking a proof takes a moment, and a message
	 * the peer sent right after its proof must not overtake it and be dropped as untrusted.
	 */
	queue: Promise<void>;
}
/** Direct connections, by peer id. */
const links = new Map<string, Link>();
/** Peers proven over the relay, by id, with the emoji to compare. */
const relayed = new Map<string, Emoji[]>();
const labels = new Map<string, string>();
/** Seals and sends a message through the relay while this device is in a household. */
let relaySend: ((to: string, message: Wire) => void) | undefined;

const isDirect = (id: string) => links.get(id)?.trusted === true;

function publish() {
	const ids = new Set([...[...links.keys()].filter(isDirect), ...relayed.keys()]);
	peers.set(
		[...ids].map((id) => {
			const direct = isDirect(id);
			return { id, label: labels.get(id) ?? 'Device', via: direct ? 'direct' : 'relay', emoji: (direct ? links.get(id)?.emoji : relayed.get(id)) ?? [] };
		})
	);
}

/** Sends `body` to one connected device, directly when it can, through the relay otherwise. */
export function send(to: string, body: unknown) {
	const channel = links.get(to)?.channel;
	if (isDirect(to) && channel?.readyState === 'open') channel.send(JSON.stringify({ type: 'data', body }));
	else if (relayed.has(to)) relaySend?.(to, { type: 'data', body });
}

/** Sends `body` to every connected device. */
export const broadcast = (body: unknown) => peers.get().forEach((peer) => send(peer.id, body));

/** What kind of device this is, for the other devices' lists. */
function deviceLabel() {
	const agent = navigator.userAgent;
	if (/iPhone/.test(agent)) return 'iPhone';
	if (/iPad/.test(agent)) return 'iPad';
	if (/Android/.test(agent)) return 'Android';
	if (/Mac/.test(agent)) return 'Mac';
	if (/Windows/.test(agent)) return 'Windows PC';
	if (/Linux/.test(agent)) return 'Linux PC';
	return 'Device';
}

/** Both ends' DTLS certificate fingerprints, as the session descriptions name them. */
const fingerprints = ({ localDescription, remoteDescription }: RTCPeerConnection) =>
	[localDescription, remoteDescription].map((description) => description?.sdp.match(/a=fingerprint:(.+)/)?.[1]?.trim() ?? '');

type Signal =
	| { type: 'peers'; peers: string[] }
	| { type: 'join' | 'leave'; peer: string }
	| { type: 'offer' | 'answer'; from: string; description: RTCSessionDescriptionInit }
	| { type: 'ice'; from: string; candidate: RTCIceCandidateInit }
	| { type: 'relay'; from: string; box: string };

/** What devices say to each other, over a data channel or sealed inside a relay message. */
type Wire =
	| { type: 'hello'; label: string; nonce?: string }
	| { type: 'proof'; proof: string }
	| { type: 'data'; body: unknown };

/** Joins the household with this key: connects to every device present and to each that arrives later. Returns the function that leaves. */
export function join(key: string): () => void {
	const canDirect = typeof RTCPeerConnection !== 'undefined';
	const sealing = relayKey(key);
	const timers = new Set<ReturnType<typeof setTimeout>>();
	let socket: WebSocket | undefined;
	let left = false;
	// Signals are handled one at a time, so an ICE candidate never overtakes the offer it belongs to.
	let queue = Promise.resolve();

	const signal = (to: string, message: object) => {
		if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ to, ...message }));
	};
	relaySend = (to, message) =>
		void sealing.then((relay) => seal(relay, message, route(self, to))).then((box) => signal(to, { type: 'relay', box }));
	const helloByRelay = (to: string) => relaySend?.(to, { type: 'hello', label: deviceLabel() });

	/** Falls back to the relay for `id` unless a direct connection opens in time. */
	function fallBack(id: string) {
		const timer = setTimeout(
			() => {
				timers.delete(timer);
				if (!isDirect(id) && !relayed.has(id)) helloByRelay(id);
			},
			canDirect ? DIRECT_GRACE_MS : 0
		);
		timers.add(timer);
	}

	function drop(id: string, link = links.get(id)) {
		if (!link || links.get(id) !== link) return;
		links.delete(id);
		link.channel?.close();
		link.connection.close();
		publish();
	}

	function forget(id: string) {
		drop(id);
		relayed.delete(id);
		labels.delete(id);
		publish();
	}

	async function onDirect(id: string, link: Link, message: Wire) {
		if (message.type === 'hello' && message.nonce) {
			labels.set(id, message.label);
			link.channel?.send(JSON.stringify({ type: 'proof', proof: await prove(key, message.nonce, fingerprints(link.connection)) }));
		} else if (message.type === 'proof') {
			if (!(await verify(key, link.nonce, fingerprints(link.connection), message.proof))) return drop(id, link);
			link.emoji = await verificationEmoji(fingerprints(link.connection));
			link.trusted = true;
			publish();
		} else if (message.type === 'data' && link.trusted) {
			for (const listener of listeners) listener(id, message.body);
		}
	}

	/** Sealing already proves the household key: only its holders can produce a box that opens. */
	async function onRelay(from: string, box: string) {
		const message = (await unseal(await sealing, box, route(from, self))) as Wire | undefined;
		if (message?.type === 'hello') {
			labels.set(from, message.label);
			const fresh = !relayed.has(from);
			// Both ends hash the same household key and the same two devices; only key holders can.
			relayed.set(from, await verificationEmoji(['relay', key, self, from]));
			publish();
			if (fresh) helloByRelay(from);
		} else if (message?.type === 'data' && relayed.has(from)) {
			for (const listener of listeners) listener(from, message.body);
		}
	}

	function connect(id: string, offer: boolean): Link {
		drop(id);
		const connection = new RTCPeerConnection({ iceServers: ICE_SERVERS });
		const link: Link = { connection, nonce: newNonce(), trusted: false, queue: Promise.resolve() };
		links.set(id, link);
		connection.onicecandidate = ({ candidate }) => candidate && signal(id, { type: 'ice', candidate });
		connection.onconnectionstatechange = () => {
			if (connection.connectionState !== 'failed') return;
			drop(id, link);
			fallBack(id);
		};
		const use = (channel: RTCDataChannel) => {
			link.channel = channel;
			channel.onopen = () => channel.send(JSON.stringify({ type: 'hello', nonce: link.nonce, label: deviceLabel() }));
			channel.onmessage = ({ data }) => {
				link.queue = link.queue.then(() => onDirect(id, link, JSON.parse(data) as Wire)).catch((error) => console.warn('Sync: a message failed', error));
			};
			channel.onclose = () => drop(id, link);
		};
		if (offer) {
			use(connection.createDataChannel('spaar'));
			connection.onnegotiationneeded = async () => {
				await connection.setLocalDescription();
				signal(id, { type: 'offer', description: connection.localDescription });
			};
		} else connection.ondatachannel = ({ channel }) => use(channel);
		return link;
	}

	async function onSignal(message: Signal) {
		switch (message.type) {
			// The device that arrives calls everyone present; the others wait for its offer. Both
			// sides fall back to the relay if no direct connection opens.
			case 'peers':
				for (const id of message.peers) {
					if (canDirect) connect(id, true);
					fallBack(id);
				}
				return;
			case 'join':
				return fallBack(message.peer);
			case 'leave':
				return forget(message.peer);
			case 'offer': {
				if (!canDirect) return;
				const { connection } = connect(message.from, false);
				await connection.setRemoteDescription(message.description);
				await connection.setLocalDescription();
				return signal(message.from, { type: 'answer', description: connection.localDescription });
			}
			case 'answer':
				return links.get(message.from)?.connection.setRemoteDescription(message.description);
			case 'ice':
				return links.get(message.from)?.connection.addIceCandidate(message.candidate);
			case 'relay':
				return onRelay(message.from, message.box);
		}
	}

	async function open() {
		signaling.set('connecting');
		const room = await roomOf(key);
		if (left) return;
		socket = new WebSocket(`${signalUrl()}/rooms/${room}?peer=${self}`);
		socket.onopen = () => signaling.set('on');
		socket.onmessage = ({ data }) => {
			queue = queue.then(() => onSignal(JSON.parse(data) as Signal)).catch((error) => console.warn('Sync: a signal failed', error));
		};
		socket.onclose = () => {
			signaling.set('off');
			// Relayed peers are unreachable without the server; direct ones stay connected.
			relayed.clear();
			publish();
			if (!left) timers.add(setTimeout(open, RECONNECT_MS));
		};
	}

	void open();
	return () => {
		left = true;
		timers.forEach(clearTimeout);
		socket?.close();
		for (const id of [...links.keys()]) drop(id);
		relayed.clear();
		relaySend = undefined;
		publish();
		signaling.set('off');
	};
}
