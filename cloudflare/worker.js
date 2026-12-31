import { DurableObject } from 'cloudflare:workers';
import Match from '../match.js';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const RECONNECT_MS = 15000;
const EMPTY_MS = 60000;

function newCode() {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    return Array.from(bytes, byte => CODE_CHARS[byte % CODE_CHARS.length]).join('');
}

function send(ws, event, data) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ event, data }));
}

function reject(event) {
    // Use the socket protocol for join errors so browsers can display a reason.
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    send(server, event);
    server.close(4004, event);
    return new Response(null, { status: 101, webSocket: client });
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        // Keep the original workers.dev links playable. Only the games
        // domain has a directory at its root. Both URLs share lobby codes.
        if (url.pathname === '/tiles' || url.pathname === '/tiles/index.html') {
            url.pathname = '/tiles/';
            return Response.redirect(url, 307);
        }
        if (url.pathname === '/') {
            if (url.hostname === 'games.matv.fun') url.pathname = '/coolmatgames';
            return env.ASSETS.fetch(new Request(url, request));
        }
        if (url.pathname.startsWith('/tiles/')) {
            url.pathname = url.pathname.slice('/tiles'.length);
            if (url.pathname !== '/ws') return env.ASSETS.fetch(new Request(url, request));
        }
        if (url.pathname !== '/ws') return new Response('Not found', { status: 404 });
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
            return new Response('WebSocket required', { status: 426 });
        }
        const origin = request.headers.get('Origin');
        if (origin && origin !== url.origin && origin !== 'https://moveordieio.vercel.app') {
            return new Response('Origin denied', { status: 403 });
        }

        const requested = url.searchParams.get('room')?.trim().toUpperCase();
        if (requested !== undefined && (requested.length !== 6 ||
            [...requested].some(c => !CODE_CHARS.includes(c)))) return reject('lobby_missing');

        // Only the router may allocate a new code. A failed invite never creates
        // an unrelated game with the same code.
        for (let attempt = 0; attempt < 4; attempt++) {
            const code = requested ?? newCode();
            const stub = env.LOBBIES.getByName(code);
            url.pathname = requested ? '/join' : '/create';
            url.search = '?room=' + code;
            const response = await stub.fetch(new Request(url, request));
            if (response.status !== 409) return response;
        }
        return new Response('Retry later', { status: 503 });
    }
};

export class GameLobby extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        const saved = ctx.storage.kv.get('lobby');
        this.code = saved?.code;
        this.match = Object.assign(new Match(), saved?.match);
        this.messages = saved?.messages ?? [];
        // Tokens and disconnect deadlines stay private to this Durable Object.
        this.sessions = saved?.sessions ?? {};
        this.emptyUntil = saved?.emptyUntil ?? 0;
        this.connections = new Map();
        this.pending = new Map();
        this.nextAlarm = saved ? 0 : Infinity;
        this.nextSave = 0;
        this.saveTimer = null;

        ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(
            '{"event":"ping"}', '{"event":"pong"}'
        ));
        for (const ws of ctx.getWebSockets()) {
            const id = ws.deserializeAttachment()?.id;
            if (this.sessions[id]) this.attach(ws, id);
        }
        // Hibernation preserves sockets. A redeploy or runtime restart may not.
        const now = Date.now();
        for (const [id, session] of Object.entries(this.sessions)) {
            if (!this.connections.has(id) && !session.expires) session.expires = now + RECONNECT_MS;
        }
    }

    fetch(request) {
        if (this.code) this.tick(Date.now());
        const url = new URL(request.url);
        if (url.pathname === '/create') {
            if (this.code) return new Response(null, { status: 409 });
            this.code = url.searchParams.get('room');
            this.emptyUntil = Date.now() + EMPTY_MS;
        } else if (!this.code) return reject('lobby_missing');

        if (this.pending.size >= 8) return reject('game_full');
        const [client, ws] = Object.values(new WebSocketPair());
        this.ctx.acceptWebSocket(ws);
        // An unauthenticated socket does not occupy a player slot.
        this.pending.set(ws, setTimeout(() => {
            this.pending.delete(ws);
            ws.close(4008, 'Join timed out');
        }, 10000));
        return new Response(null, { status: 101, webSocket: client });
    }

    attach(ws, id) {
        this.connections.set(id, { ws, nextSnapshot: 0, recent: [] });
    }

    join(ws, data, now) {
        clearTimeout(this.pending.get(ws));
        this.pending.delete(ws);
        const token = data?.token;
        let id = Object.keys(this.sessions).find(key =>
            this.sessions[key].token === token && this.connections.get(key)?.ws.readyState !== WebSocket.OPEN);
        if (id) {
            this.sessions[id].expires = 0;
            // A reload starts a fresh performance.now() clock. Peers must
            // discard buffered samples produced on the old clock as well.
            for (const p of Object.values(this.match.players)) {
                if (p.id === id || (p.bot && this.match.host === id)) {
                    p.t = -1;
                    p.revision = (p.revision || 0) + 1;
                }
            }
        } else {
            id = crypto.randomUUID();
            if (!this.match.join(id)) {
                send(ws, 'game_full');
                ws.close(4004, 'game_full');
                return;
            }
            if (typeof data?.name === 'string') this.match.rename(id, data.name);
            this.sessions[id] = { token: crypto.randomUUID(), expires: 0 };
        }
        this.emptyUntil = 0;
        ws.serializeAttachment({ id });
        this.attach(ws, id);
        send(ws, 'welcome', { id, code: this.code, token: this.sessions[id].token });
        this.publish(now);
        send(ws, 'chat_history', this.messages);
    }

    detach(ws, immediate = false) {
        clearTimeout(this.pending.get(ws));
        this.pending.delete(ws);
        const id = ws.deserializeAttachment()?.id;
        if (this.connections.get(id)?.ws !== ws) return;
        this.connections.delete(id);
        const now = Date.now();
        this.sessions[id].expires = immediate ? now : now + RECONNECT_MS;
        if (immediate) this.tick(now);
        else this.publish(now);
    }

    webSocketClose(ws) {
        this.detach(ws);
        ws.close(1000, 'Disconnected');
    }

    webSocketError(ws) {
        this.detach(ws);
        ws.close(1011, 'Socket error');
    }

    emit(event, data, except) {
        const frame = JSON.stringify({ event, data });
        for (const { ws } of this.connections.values()) {
            if (ws !== except && ws.readyState === WebSocket.OPEN) ws.send(frame);
        }
    }

    snapshot(now) {
        return { code: this.code, ...this.match.snapshot(now) };
    }

    publish(now) {
        this.save();
        this.schedule();
        this.emit('room', this.snapshot(now));
    }

    // A single row per lobby in SQLite-backed Durable Object storage.
    // Flush structural changes, coalesce high-frequency movement and paint.
    save() {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
        this.nextSave = Date.now() + 1000;
        this.ctx.storage.kv.put('lobby', {
            code: this.code, match: { ...this.match }, messages: this.messages,
            sessions: this.sessions, emptyUntil: this.emptyUntil
        });
    }

    checkpoint(now) {
        if (this.saveTimer) return;
        if (now >= this.nextSave) return this.save();
        this.saveTimer = setTimeout(() => this.save(), this.nextSave - now);
    }

    schedule() {
        const { deadline, nextDrop } = this.match;
        const times = [deadline, nextDrop, this.emptyUntil, ...Object.values(this.sessions).map(s => s.expires)];
        const at = Math.min(...times.filter(Boolean));
        if (this.nextAlarm === at) return;
        this.nextAlarm = at;
        if (Number.isFinite(at)) this.ctx.storage.setAlarm(at);
        else this.ctx.storage.deleteAlarm();
    }

    alarm() {
        this.nextAlarm = 0;
        this.tick(Date.now());
    }

    tick(now) {
        if (this.emptyUntil && now >= this.emptyUntil) {
            // Free the entire SQLite allocation, including alarm metadata.
            // No old handshake may join a future game that reuses this code.
            for (const [ws, timeout] of this.pending) {
                clearTimeout(timeout);
                send(ws, 'lobby_missing');
                ws.close(4004, 'lobby_missing');
            }
            this.pending.clear();
            this.ctx.storage.deleteAll();
            this.code = undefined;
            this.emptyUntil = 0;
            this.nextAlarm = Infinity;
            return;
        }
        let changed = false;
        for (const [id, session] of Object.entries(this.sessions)) {
            if (session.expires && now >= session.expires) {
                this.match.leave(id);
                delete this.sessions[id];
                changed = true;
            }
        }
        if (changed && !this.match.host) {
            this.messages = [];
            this.emptyUntil = now + EMPTY_MS;
        }
        if (this.match.advance(now)) changed = true;
        const drop = this.match.drop(now);
        if (changed) this.publish(now);
        else {
            if (drop) {
                this.emit('weapon', drop);
                this.save();
            }
            this.schedule();
        }
    }

    chat(id, client, text, now) {
        if (typeof text !== 'string' || text.length > 400) return;
        text = text.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
        if (!text || Array.from(text).length > 200) return;
        const { recent, ws } = client;
        while (recent.length && recent[0] <= now - 5000) recent.shift();
        if (recent.length >= 5) return send(ws, 'chat_limited');
        recent.push(now);
        const { name, color } = this.match.players[id];
        const message = { id, name, color, text };
        this.messages.push(message);
        if (this.messages.length > 40) this.messages.shift();
        this.save();
        this.emit('chat', message);
    }

    webSocketMessage(ws, raw) {
        if (typeof raw !== 'string' || raw.length > 2048) return ws.close(1009, 'Frame too large');
        let frame;
        try { frame = JSON.parse(raw); }
        catch { return ws.close(1007, 'Invalid JSON'); }
        if (!frame || typeof frame.event !== 'string') return;
        const { event, data } = frame;
        const now = Date.now();
        if (now >= this.nextAlarm) this.tick(now);
        if (this.pending.has(ws)) {
            if (event !== 'hello') return ws.close(4001, 'Expected hello');
            return this.join(ws, data, now);
        }

        const id = ws.deserializeAttachment()?.id;
        const client = this.connections.get(id);
        if (client?.ws !== ws) return;
        const match = this.match;
        let changed;
        switch (event) {
        case 'leave':
            this.detach(ws, true);
            return ws.close(1000, 'Left lobby');
        case 'ping': return send(ws, 'pong');
        case 'latency_check': return send(ws, 'latency_check', data);
        case 'debug_snapshot':
            if (!Number.isFinite(data) || now < client.nextSnapshot) return;
            client.nextSnapshot = now + 200;
            return send(ws, 'debug_snapshot', { request: data, ...this.snapshot(now) });
        case 'chat': return this.chat(id, client, data, now);
        case 'rename': changed = match.rename(id, data); break;
        case 'bot': changed = match.changeBot(id, data); break;
        case 'duration': changed = match.configure(id, data); break;
        case 'weapons': changed = match.setWeapons(id, data); break;
        case 'map': changed = match.setMap(id, data); break;
        case 'mode': changed = match.setMode(id, data); break;
        case 'start': changed = match.start(id, now); break;
        case 'lobby': changed = match.lobby(id); break;
        case 'update_moves': {
            const move = match.move(id, data, now);
            if (!move) return;
            this.emit('update_moves', move, ws);
            const pickup = match.collect(move.id, now);
            if (pickup) {
                this.emit('weapon', pickup);
                this.save();
            } else this.checkpoint(now);
            return;
        }
        case 'paint': {
            const paint = match.paint(id, data, now);
            if (paint) {
                this.emit('paint', paint);
                this.checkpoint(now);
            }
            return;
        }
        case 'fire': {
            const shot = match.fire(id, data, now);
            if (shot) {
                this.emit('weapon', shot);
                this.save();
            }
            return;
        }
        }
        if (changed) this.publish(now);
    }
}
