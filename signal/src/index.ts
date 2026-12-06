/**
 * Signaling for Spaar's peer-to-peer sync. Devices of one household meet in a room named after a
 * hash of their household key, so this server never learns the key. It relays the messages that
 * set up a direct WebRTC connection (offers, answers, ICE candidates) and tells devices who else
 * is present. Devices that can't connect directly send each other their data through it instead,
 * encrypted end to end with a key derived from the household key, so it only ever forwards
 * ciphertext it can't read.
 *
 * It runs in the app's own Worker, which hands it every request under /signal (see wrangler.jsonc).
 *
 * A device connects with `GET /signal/rooms/<room>?peer=<session id>` as a WebSocket. It then receives
 * `{type: 'peers', peers}` with everyone already present, `{type: 'join', peer}` and
 * `{type: 'leave', peer}` as others come and go, and every message another peer addressed to it
 * as `{...message, from}`. It sends `{to, ...message}` to address one peer.
 *
 * A room stores nothing: it only holds open WebSockets, so it is gone once nobody is present.
 */
import { DurableObject } from 'cloudflare:workers';

const ROOM = /^[0-9a-f]{64}$/;
const PEER = /^[0-9a-f-]{36}$/;
/** Room for a whole relayed budget; Durable Object WebSocket messages may be up to 32 MiB. */
const MAX_MESSAGE = 4 * 1024 * 1024;

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		const [, prefix, kind, room] = url.pathname.split('/');
		if (prefix !== 'signal' || kind !== 'rooms' || !ROOM.test(room ?? '') || !PEER.test(url.searchParams.get('peer') ?? ''))
			return new Response('Not found', { status: 404 });
		if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
		return env.ROOMS.getByName(room!).fetch(request);
	}
} satisfies ExportedHandler<Env>;

/** One household's meeting point. Each WebSocket is tagged with its peer's session id. */
export class Room extends DurableObject<Env> {
	async fetch(request: Request) {
		const peer = new URL(request.url).searchParams.get('peer')!;
		const present = this.ctx.getWebSockets().map((socket) => this.peerOf(socket));
		const { 0: client, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server, [peer]);
		server.send(JSON.stringify({ type: 'peers', peers: present }));
		this.broadcast(peer, { type: 'join', peer });
		return new Response(null, { status: 101, webSocket: client });
	}

	async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
		if (typeof data !== 'string' || data.length > MAX_MESSAGE) return;
		let message: unknown;
		try {
			message = JSON.parse(data);
		} catch {
			return; // Not JSON, so not signaling: drop it.
		}
		if (!message || typeof message !== 'object' || !('to' in message) || typeof message.to !== 'string') return;
		const { to, ...rest } = message;
		const relayed = JSON.stringify({ ...rest, from: this.peerOf(socket) });
		for (const target of this.ctx.getWebSockets(to)) target.send(relayed);
	}

	async webSocketClose(socket: WebSocket) {
		const peer = this.peerOf(socket);
		socket.close();
		this.broadcast(peer, { type: 'leave', peer });
	}

	async webSocketError(socket: WebSocket) {
		await this.webSocketClose(socket);
	}

	private peerOf(socket: WebSocket) {
		return this.ctx.getTags(socket)[0]!;
	}

	private broadcast(except: string, message: object) {
		const text = JSON.stringify(message);
		for (const socket of this.ctx.getWebSockets()) if (this.peerOf(socket) !== except) socket.send(text);
	}
}
