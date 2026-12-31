var express = require('express');
var app = express();
var server = require('http').Server(app);
var io = require('socket.io').listen(server);
var map = require('./public/assets/maps/map_01.json');
var ground = map.layers.find(function (layer) { return layer.name === 'ground'; });

app.use(express.static(__dirname + '/public'));

var players = {};
var spawns = [
    { color: 'blue', x: 260, y: 100 },
    { color: 'yellow', x: 1320, y: 100 },
    { color: 'green', x: 1100, y: 650 },
    { color: 'pink', x: 525, y: 650 }
];
var tiles = {};
var score = 0;

io.on('connection', function (socket) {
    var spawn = spawns.find(function (slot) {
        return !Object.values(players).some(function (p) { return p.color === slot.color; });
    });
    if (!spawn) {
        socket.emit('game_full');
        socket.disconnect();
        return;
    }

    var player = { id: socket.id, color: spawn.color, x: spawn.x, y: spawn.y, t: -1 };
    players[socket.id] = player;
    socket.emit('board', { tiles: tiles, score: score });
    io.emit('new_player', players);

    socket.on('disconnect', function () {
        delete players[socket.id];
        io.emit('lost_player', socket.id);
        if (!Object.keys(players).length) {
            tiles = {};
            score = 0;
        }
    });

    socket.on('latency_check', function (reply) {
        if (typeof reply === 'function') reply();
    });

    // Only answer the inspecting player. Send the same game state exposed on
    // join, without turning diagnostics into a broadcast to the whole room.
    var nextSnapshot = 0;
    socket.on('debug_snapshot', function (request) {
        var now = Date.now();
        if (!Number.isFinite(request) || now < nextSnapshot) return;
        nextSnapshot = now + 200;
        socket.emit('debug_snapshot', { request: request, players: players, tiles: tiles, score: score });
    });

    socket.on('update_moves', function (state) {
        if (!state || ![state.x, state.y, state.vx, state.vy, state.t].every(Number.isFinite) ||
            state.x < 0 || state.x > map.width * map.tilewidth ||
            state.y < 0 || state.y > map.height * map.tileheight ||
            Math.abs(state.vx) > 2000 || Math.abs(state.vy) > 2000 ||
            ![-1, 0, 1].includes(state.direction) || state.t <= player.t) return;

        player.x = state.x;
        player.y = state.y;
        player.t = state.t;
        socket.broadcast.emit('update_moves', {
            id: socket.id,
            state: { t: state.t, x: state.x, y: state.y, vx: state.vx, vy: state.vy, direction: state.direction }
        });
    });

    // Only the owner simulates collisions. Serialize color changes here so
    // everyone, including late joiners, sees the same tiles and score.
    socket.on('paint', function (index) {
        if (!Number.isInteger(index) || ground.data[index] !== 1 || tiles[index] === player.color) return;

        tiles[index] = player.color;
        score++;
        io.emit('paint', { index: index, color: player.color, score: score });
    });
});

if (require.main === module) {
    server.listen(process.env.PORT || 8080, process.env.HOST, function () {
        console.log('Listening on ' + server.address().port);
    });
}

module.exports = server;
