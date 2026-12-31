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
    clearTimeout(timer);
    io.emit('room', match.snapshot(Date.now()));
    if (match.deadline) {
        timer = setTimeout(() => {
            match.advance(Date.now());
            publish();
        }, Math.max(0, match.deadline - Date.now()));
    }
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
        const move = match.move(id, state, Date.now());
        if (move) socket.broadcast.emit('update_moves', move);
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
