var options = new URLSearchParams(location.search);
var showPhysics = options.has('physics');
var game = new Phaser.Game({
    width: 27 * 62,
    height: 15 * 62,
    renderer: Phaser.AUTO,
    enableDebug: showPhysics,
    state: { preload: preload, create: create, update: update, render: render }
});

var player;
var socket;
var players = {};
var cursors;
var scoreText;
var map, layer;
var tick = 0;
var colorHash = {
    blue: { num: 11, tint: 0x5dc9d6 },
    yellow: { num: 12, tint: 0xcac34a },
    green: { num: 13, tint: 0x87d65b },
    pink: { num: 14, tint: 0xcd45ca }
};

function preload() {
    game.stage.disableVisibilityChange = true; // Allow side-by-side windows.
    game.load.tilemap('map_basic', 'assets/maps/map_01.json', null, Phaser.Tilemap.TILED_JSON);
    game.load.image('tiles', 'assets/sprites/tilelistspritesheet.png');
    game.load.spritesheet('dude', 'assets/dude.png', 32, 48);
    game.scale.scaleMode = Phaser.ScaleManager.SHOW_ALL;
    game.scale.pageAlignVertically = true;
    game.scale.pageAlignHorizontally = true;
}

function create() {
    game.physics.startSystem(Phaser.Physics.ARCADE);
    game.stage.backgroundColor = '#676a70';
    map = game.add.tilemap('map_basic');
    map.addTilesetImage('map_basic', 'tiles');
    layer = map.createLayer('ground');
    map.setCollisionBetween(1, 25);
    layer.resizeWorld();
    map.setTileIndexCallback([1, 11, 12, 13, 14], touchTile, this);
    scoreText = game.add.text(16, 16, 'Connecting…', { fontSize: '32px', fill: '#000' });
    cursors = game.input.keyboard.createCursorKeys();

    socket = io();
    if (options.has('debug')) showNetworkStats();
    socket.on('board', function (board) {
        layer.layer.data.forEach(function (row) {
            row.forEach(function (tile) {
                if (tile.index < 1) return;
                var color = board.tiles[tile.y * map.width + tile.x];
                tile.index = color ? colorHash[color].num : 1;
                tile.lastTouch = undefined;
            });
        });
        layer.dirty = true;
        scoreText.text = 'SCORE: ' + board.score;
    });
    socket.on('new_player', function (roster) {
        Object.keys(roster).forEach(function (id) {
            if (!players[id]) players[id] = new Player(game, roster[id], id === socket.id);
        });
        player = players[socket.id];
    });
    socket.on('lost_player', removePlayer);
    socket.on('disconnect', function () {
        Object.keys(players).forEach(removePlayer);
        player = null;
        scoreText.text = 'Reconnecting…';
    });
    socket.on('game_full', function () {
        socket.disconnect();
        scoreText.text = 'Game full. Reload when a spot opens.';
    });
    socket.on('update_moves', simulateLag(function (data) {
        var remote = players[data.id];
        if (remote && remote !== player) remote.movement.push(data.state, performance.now());
    }));
    socket.on('paint', function (data) {
        var tile = map.getTile(data.index % map.width, Math.floor(data.index / map.width));
        paintTile(tile, data.color);
        scoreText.text = 'SCORE: ' + data.score;
    });
}

function showNetworkStats() {
    game.time.advancedTiming = true;
    var stats = game.add.text(game.width - 16, 16, '', { fontSize: '26px', fill: '#000' });
    stats.anchor.x = 1;
    game.time.events.loop(1000, function () {
        if (!socket.connected) {
            stats.text = '';
            return;
        }
        var start = performance.now();
        var transport = socket.io.engine.transport.name;
        socket.emit('latency_check', function () {
            var ms = Math.round(performance.now() - start);
            stats.text = game.time.fps + ' FPS   ' + transport + '   RTT ' + ms + ' ms';
        });
    });
}

// Optional delay on received movement for local multiplayer testing.
// Preserve Socket.IO ordering even when two random delays would cross.
function simulateLag(handler) {
    var lag = Math.min(2000, Math.max(0, Number(options.get('lag')) || 0));
    if (!lag) return handler;
    var jitter = Math.min(lag, Math.max(0, Number(options.get('jitter')) || 0));
    var due = 0;
    return function (data) {
        var now = performance.now();
        due = Math.max(due, now + lag + (2 * Math.random() - 1) * jitter);
        setTimeout(function () { handler(data); }, due - now);
    };
}

function removePlayer(id) {
    if (!players[id]) return;
    players[id].sprite.destroy();
    delete players[id];
}

function paintTile(tile, color) {
    var index = colorHash[color].num;
    if (tile.index === index) return;
    // All colors share the same collision faces. Only the art changes.
    tile.index = index;
    layer.dirty = true;
}

function touchTile(sprite, tile) {
    // A continuous contact counts once, even when two players share a tile.
    if (tile.lastTouch === undefined || tile.lastTouch < tick - 1) {
        paintTile(tile, player.data.color);
        socket.emit('paint', tile.y * map.width + tile.x);
    }
    tile.lastTouch = tick;
    return true;
}

function update() {
    if (!player) return;
    var now = performance.now();
    tick++;
    game.physics.arcade.collide(player.sprite, layer);
    var state = player.updateLocal(cursors, now);
    if (state) socket.emit('update_moves', state);
    for (var id in players) {
        if (players[id] !== player) players[id].updateRemote(now);
    }
}

function render() {
    if (showPhysics && player) game.debug.bodyInfo(player.sprite, 140, 100);
}
