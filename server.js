const express = require('express');
const app = express();
const server = require('http').Server(app);
const io = require('socket.io').listen(server);
const Match = require('./match');
const { randomInt } = require('node:crypto');
const lobbies = new Map();
const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

app.use(express.static(__dirname + '/public'));

function newCode() {
    let code;
    do {
        code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
    } while (lobbies.has(code));
    return code;
}

class Lobby {
    constructor() {
        this.code = newCode();
        this.match = new Match();
        this.messages = [];
        lobbies.set(this.code, this);
    }

    emit(name, payload) {
        io.to(this.code).emit(name, payload);
    }

    snapshot(now) {
        return { code: this.code, ...this.match.snapshot(now) };
    }

    publish() {
        this.emit('room', this.snapshot(Date.now()));
        this.schedule();
    }

    // Keep only the next round transition or weapon drop scheduled per room.
    schedule() {
        clearTimeout(this.timer);
        const match = this.match;
        if (!match.host) {
            // Retain the code briefly for refreshes. No chat or match survives.
            this.messages = [];
            this.timer = setTimeout(() => lobbies.delete(this.code), 60000);
            this.timer.unref();
            return;
        }
        if (!match.deadline) return;
        const next = match.nextDrop ? Math.min(match.nextDrop, match.deadline) : match.deadline;
        this.timer = setTimeout(() => {
            const now = Date.now();
            if (match.advance(now)) return this.publish();
            const drop = match.drop(now);
            if (drop) this.emit('weapon', drop);
            this.schedule();
        }, Math.max(0, next - Date.now()));
    }
}

io.on('connection', socket => {
    const id = socket.id;
    let lobby;
    function leave() {
        lobby.match.leave(id);
        lobby.publish();
    }

    function enter(target) {
        if (!target) return socket.emit('lobby_missing');
        if (target === lobby) return socket.emit('room', lobby.snapshot(Date.now()));
        // Reserve a slot before leaving the old room. A typo or full room
        // must not cost the player their existing seat.
        if (!target.match.join(id)) return socket.emit('game_full');
        if (lobby) {
            const previous = lobby.match.players[id];
            if (previous.name !== 'Player ' + (previous.slot + 1)) target.match.rename(id, previous.name);
            socket.leave(lobby.code);
            leave();
        }
        lobby = target;
        socket.join(lobby.code);
        lobby.publish();
        socket.emit('chat_history', lobby.messages);
    }

    function find(code) {
        if (typeof code === 'string' && code.length <= 32) return lobbies.get(code.trim().toUpperCase());
    }
    const requested = socket.handshake.query.room;
    enter(requested === undefined ? new Lobby() : find(requested));
    if (!lobby) return socket.disconnect();

    socket.on('disconnect', leave);
    socket.on('join_lobby', code => {
        if (lobby.match.phase === 'lobby') enter(find(code));
    });

    const recentMessages = [];
    socket.on('chat', text => {
        if (typeof text !== 'string' || text.length > 400) return;
        text = text.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
        if (!text || Array.from(text).length > 200) return;
        const now = Date.now();
        while (recentMessages.length && recentMessages[0] <= now - 5000) recentMessages.shift();
        if (recentMessages.length >= 5) return socket.emit('chat_limited');
        recentMessages.push(now);
        const { name, color } = lobby.match.players[id];
        const message = { id, name, color, text };
        lobby.messages.push(message);
        if (lobby.messages.length > 40) lobby.messages.shift();
        lobby.emit('chat', message);
    });

    socket.on('rename', name => {
        if (lobby.match.rename(id, name)) lobby.publish();
    });
    socket.on('bot', slot => {
        if (lobby.match.changeBot(id, slot)) lobby.publish();
    });
    socket.on('duration', seconds => {
        if (lobby.match.configure(id, seconds)) lobby.publish();
    });
    socket.on('weapons', enabled => {
        if (lobby.match.setWeapons(id, enabled)) lobby.publish();
    });
    socket.on('fire', data => {
        const shot = lobby.match.fire(id, data, Date.now());
        if (shot) lobby.emit('weapon', shot);
    });
    socket.on('start', () => {
        if (lobby.match.start(id, Date.now())) lobby.publish();
    });
    socket.on('lobby', () => {
        if (lobby.match.lobby(id)) lobby.publish();
    });

    socket.on('latency_check', reply => {
        if (typeof reply === 'function') reply();
    });
    let nextSnapshot = 0;
    socket.on('debug_snapshot', request => {
        const now = Date.now();
        if (!Number.isFinite(request) || now < nextSnapshot) return;
        nextSnapshot = now + 200;
        socket.emit('debug_snapshot', { request, ...lobby.snapshot(now) });
    });
    socket.on('update_moves', state => {
        const now = Date.now();
        const move = lobby.match.move(id, state, now);
        if (!move) return;
        socket.to(lobby.code).emit('update_moves', move);
        const pickup = lobby.match.collect(move.id, now);
        if (pickup) lobby.emit('weapon', pickup);
    });
    socket.on('paint', data => {
        const change = lobby.match.paint(id, data, Date.now());
        if (change) lobby.emit('paint', change);
    });
});

if (require.main === module) {
    server.listen(process.env.PORT || 8080, process.env.HOST, function () {
        console.log('Listening on ' + server.address().port);
    });
}

module.exports = server;
