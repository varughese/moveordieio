const express = require('express');
const app = express();
const server = require('http').Server(app);
const io = require('socket.io').listen(server);
const Match = require('./match');
const match = new Match();
let timer;

app.use(express.static(__dirname + '/public'));

// Publish on transitions, not every second. The clients render the remaining
// time locally using the server's clock sample and authoritative deadline.
function publish() {
    io.emit('room', match.snapshot(Date.now()));
    schedule();
}

function schedule() {
    clearTimeout(timer);
    if (!match.deadline) return;
    const next = match.nextDrop ? Math.min(match.nextDrop, match.deadline) : match.deadline;
    timer = setTimeout(() => {
        const now = Date.now();
        if (match.advance(now)) return publish();
        const drop = match.drop(now);
        if (drop) io.emit('weapon', drop);
        schedule();
    }, Math.max(0, next - Date.now()));
}

io.on('connection', socket => {
    const id = socket.id;
    if (!match.join(id)) {
        socket.emit('game_full');
        socket.disconnect();
        return;
    }
    publish();

    socket.on('disconnect', () => {
        match.leave(id);
        publish();
    });
    socket.on('rename', name => {
        if (match.rename(id, name)) publish();
    });
    socket.on('bot', slot => {
        if (match.changeBot(id, slot)) publish();
    });
    socket.on('duration', seconds => {
        if (match.configure(id, seconds)) publish();
    });
    socket.on('weapons', enabled => {
        if (match.setWeapons(id, enabled)) publish();
    });
    socket.on('fire', data => {
        const shot = match.fire(id, data, Date.now());
        if (shot) io.emit('weapon', shot);
    });
    socket.on('start', () => {
        if (match.start(id, Date.now())) publish();
    });
    socket.on('lobby', () => {
        if (match.lobby(id)) publish();
    });

    socket.on('latency_check', reply => {
        if (typeof reply === 'function') reply();
    });
    let nextSnapshot = 0;
    socket.on('debug_snapshot', request => {
        const now = Date.now();
        if (!Number.isFinite(request) || now < nextSnapshot) return;
        nextSnapshot = now + 200;
        socket.emit('debug_snapshot', { request, ...match.snapshot(now) });
    });
    socket.on('update_moves', state => {
        const now = Date.now();
        const move = match.move(id, state, now);
        if (!move) return;
        socket.broadcast.emit('update_moves', move);
        const pickup = match.collect(move.id, now);
        if (pickup) io.emit('weapon', pickup);
    });
    socket.on('paint', data => {
        const change = match.paint(id, data, Date.now());
        if (change) io.emit('paint', change);
    });
});

if (require.main === module) {
    server.listen(process.env.PORT || 8080, process.env.HOST, function () {
        console.log('Listening on ' + server.address().port);
    });
}

module.exports = server;
