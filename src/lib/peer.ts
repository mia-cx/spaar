/**
 * Direct connections between a household's devices. Every device that joins connects to every
 * other one present (a full mesh), over WebRTC data channels, which are encrypted end to end.
 * The signaling server only introduces devices; a peer counts as connected once it has proved it
 * holds the household key over that very connection (see `prove` in pairing.ts).
 *
 * Use: `join(key)` while the app runs (returns the function that leaves), read `peers` for who is
 * connected, `send` or `broadcast` a JSON-serialisable message, and `onMessage` to receive them.
 */
import { atom } from 'nanostores';
import { newNonce, prove, roomOf, verify } from './pairing';

/** A connected device: its id for this session and what kind of device it is. */
export interface Peer {
	id: string;
	label: string;
}

/** Devices connected right now, each proven to hold the household key. */
export const peers = atom<Peer[]>([]);

/** Whether this device reaches the signaling server, which it needs to find other devices. */
export const signaling = atom<'off' | 'connecting' | 'on'>('off');

const SIGNAL_URL: string =
	import.meta.env.VITE_SIGNAL_URL ?? (import.meta.env.DEV ? 'ws://localhost:8787' : 'wss://signal.spaar.maal.is');
const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const RECONNECT_MS = 3_000;

/** This device for this session. A device id that lasts comes with sync. */
const self = crypto.randomUUID();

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
	peer?: Peer;
}
const links = new Map<string, Link>();

/** Sends `body` to one connected device. */
export function send(to: string, body: unknown) {
	const link = links.get(to);
	if (link?.peer && link.channel?.readyState === 'open') link.channel.send(JSON.stringify({ type: 'data', body }));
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
	| { type: 'ice'; from: string; candidate: RTCIceCandidateInit };

type Handshake =
	| { type: 'hello'; nonce: string; label: string }
	| { type: 'proof'; proof: string }
	| { type: 'data'; body: unknown };

/** Joins the household with this key: connects to every device present and to each that arrives later. Returns the function that leaves. */
export function join(key: string): () => void {
	let socket: WebSocket | undefined;
	let left = false;
	let retry: ReturnType<typeof setTimeout> | undefined;
	// Signals are handled one at a time, so an ICE candidate never overtakes the offer it belongs to.
	let queue = Promise.resolve();

	const signal = (to: string, message: object) => {
		if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ to, ...message }));
	};

	function drop(id: string, link = links.get(id)) {
		if (!link || links.get(id) !== link) return;
		links.delete(id);
		link.channel?.close();
		link.connection.close();
		peers.set(peers.get().filter((peer) => peer.id !== id));
	}

	async function onHandshake(id: string, link: Link, message: Handshake) {
		if (message.type === 'hello') {
			link.peer = { id, label: message.label };
			link.channel?.send(JSON.stringify({ type: 'proof', proof: await prove(key, message.nonce, fingerprints(link.connection)) }));
		} else if (message.type === 'proof') {
			if (!link.peer || !(await verify(key, link.nonce, fingerprints(link.connection), message.proof))) return drop(id, link);
			peers.set([...peers.get().filter((peer) => peer.id !== id), link.peer]);
		} else if (message.type === 'data' && peers.get().some((peer) => peer.id === id)) {
			for (const listener of listeners) listener(id, message.body);
		}
	}

	function connect(id: string, offer: boolean): Link {
		drop(id);
		const connection = new RTCPeerConnection({ iceServers: ICE_SERVERS });
		const link: Link = { connection, nonce: newNonce() };
		links.set(id, link);
		connection.onicecandidate = ({ candidate }) => candidate && signal(id, { type: 'ice', candidate });
		connection.onconnectionstatechange = () => {
			if (connection.connectionState === 'failed' || connection.connectionState === 'closed') drop(id, link);
		};
		const use = (channel: RTCDataChannel) => {
			link.channel = channel;
			channel.onopen = () => channel.send(JSON.stringify({ type: 'hello', nonce: link.nonce, label: deviceLabel() }));
			channel.onmessage = ({ data }) => void onHandshake(id, link, JSON.parse(data) as Handshake);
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
			// The device that arrives calls everyone present; the others wait for its offer.
			case 'peers':
				return message.peers.forEach((id) => connect(id, true));
			case 'leave':
				return drop(message.peer);
			case 'offer': {
				const { connection } = connect(message.from, false);
				await connection.setRemoteDescription(message.description);
				await connection.setLocalDescription();
				return signal(message.from, { type: 'answer', description: connection.localDescription });
			}
			case 'answer':
				return links.get(message.from)?.connection.setRemoteDescription(message.description);
			case 'ice':
				return links.get(message.from)?.connection.addIceCandidate(message.candidate);
		}
	}

	async function open() {
		signaling.set('connecting');
		socket = new WebSocket(`${SIGNAL_URL}/rooms/${await roomOf(key)}?peer=${self}`);
		socket.onopen = () => signaling.set('on');
		socket.onmessage = ({ data }) => {
			queue = queue.then(() => onSignal(JSON.parse(data) as Signal)).catch((error) => console.warn('Sync: a signal failed', error));
		};
		socket.onclose = () => {
			signaling.set('off');
			if (!left) retry = setTimeout(open, RECONNECT_MS);
		};
	}

	void open();
	return () => {
		left = true;
		clearTimeout(retry);
		socket?.close();
		for (const id of [...links.keys()]) drop(id);
		signaling.set('off');
	};
}
