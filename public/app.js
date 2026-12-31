var options = new URLSearchParams(location.search);
var lag = Math.min(2000, Math.max(0, Number(options.get('lag')) || 0));
var jitter = Math.min(lag, Math.max(0, Number(options.get('jitter')) || 0));
var showPhysics = options.has('physics');
var game = new Phaser.Game({
    parent: 'world', width: 27 * 62, height: 15 * 62,
    renderer: Phaser.AUTO, transparent: true, antialias: false,
    enableDebug: showPhysics,
    state: { preload: preload, create: create, update: update, render: render }
});

var player, socket, cursors, inspector, map, layer, ui, room;
var players = {};
var lesson = null;
var generation = 0;
var roundEnd = 0;
var full = false;

function preload() {
    game.stage.disableVisibilityChange = true;
    game.load.tilemap('map_basic', 'assets/maps/map_01.json', null, Phaser.Tilemap.TILED_JSON);
    game.scale.scaleMode = Phaser.ScaleManager.SHOW_ALL;
}

function create() {
    game.physics.startSystem(Phaser.Physics.ARCADE);
    Art.load(game);
    map = game.add.tilemap('map_basic');
    map.addTilesetImage('map_basic', 'tiles');
    layer = map.createLayer('ground');
    map.setCollisionBetween(1, Art.tileColors.length);
    layer.resizeWorld();
    map.setTileIndexCallback(Art.tileColors.map((_, i) => i + 1), touchTile, this);
    cursors = game.input.keyboard.createCursorKeys();

    // Direct WebSocket keeps the handshake on one Vercel instance.
    socket = io({ transports: ['websocket'] });
    inspector = createInspector(game, socket, { open: options.has('debug'), lag, jitter }, readClientState);
    ui = createUI(send, startTutorial, exitTutorial);
    socket.on('room', next => {
        const reset = !room || next.round !== room.round || next.phase === 'lobby';
        const handoff = room && room.host !== next.host;
        room = next;
        roundEnd = performance.now() + (room.deadline - room.now);
        if (lesson && room.phase === 'lobby') return;
        if (lesson) stopTutorial();
        syncWorld(reset, handoff);
        ui.showRoom(room, socket.id);
    });
    socket.on('disconnect', () => {
        stopTutorial();
        clearPlayers();
        room = null;
        ui.status(full ? 'Lobby full' : 'Reconnecting…', full);
    });
    socket.on('connect_error', () => ui.status('Connecting…', true));
    socket.on('game_full', () => {
        full = true;
        socket.disconnect();
        ui.status('Lobby full', true);
    });
    socket.on('update_moves', simulateLag(data => {
        const remote = players[data.id];
        if (!lesson && remote && !remote.simulated && room.phase === 'playing' && data.state.round === room.round) {
            remote.movement.push(data.state, performance.now());
        }
    }));
    socket.on('paint', data => {
        if (lesson || !room || room.round !== data.round || !players[data.id]) return;
        room.tiles[data.index] = data.color;
        for (const change of [data, data.previous]) {
            if (!change || !players[change.id]) continue;
            const p = players[change.id].data;
            p.score = change.score;
            ui.score(p);
        }
        const tile = map.getTile(data.index % map.width, Math.floor(data.index / map.width));
        paintTile(tile, data.color);
    });
}

function clearPlayers() {
    generation++;
    Object.values(players).forEach(p => p.sprite.destroy());
    players = {};
    player = null;
}

function syncWorld(reset, handoff) {
    if (reset) clearPlayers();
    if (handoff) generation++;
    Object.keys(players).forEach(id => {
        if (!room.players[id] || (handoff && players[id].data.bot)) {
            players[id].sprite.destroy();
            delete players[id];
        }
    });
    Object.values(room.players).forEach(data => {
        const simulated = data.id === socket.id || (data.bot && room.host === socket.id);
        const p = players[data.id] || new Player(game, data, simulated);
        players[data.id] = p;
        p.data = p.sprite.data = data;
        if (p.simulated) p.sprite.body.enable = room.phase === 'playing';
        if (room.phase === 'results') {
            p.sprite.position.set(data.x, data.y);
            p.animate(0);
        }
    });
    player = players[socket.id];
    resetTiles(room.tiles);
}

function resetTiles(tiles) {
    layer.layer.data.forEach(row => row.forEach(tile => {
        if (tile.index > 0) tile.index = Art.tileIndex(tiles[tile.y * map.width + tile.x]);
    }));
    layer.dirty = true;
}

function startTutorial() {
    if (!room || room.phase !== 'lobby') return;
    clearPlayers();
    const data = { ...room.players[socket.id], x: 260, y: 140, score: 0 };
    // Two rival tiles on the starting ledge let players practice stealing.
    const rival = Art.colors[(data.slot + 1) % Art.colors.length];
    resetTiles({ [5 * map.width + 5]: rival, [5 * map.width + 6]: rival });
    player = players[socket.id] = new Player(game, data, true);
    lesson = { moved: false, jumped: false };
    ui.lesson(lesson, data);
}

function stopTutorial() {
    if (!lesson) return;
    clearPlayers();
    lesson = null;
    ui.closeLesson();
}

function exitTutorial() {
    if (!lesson) return;
    stopTutorial();
    syncWorld(true);
    ui.showRoom(room, socket.id);
}

function send(name, data) {
    if (!socket.connected) return;
    inspector.outgoing(name, data);
    socket.emit(name, data);
}

function simulateLag(handler) {
    if (!lag) return handler;
    let due = 0;
    return data => {
        const epoch = generation;
        const now = performance.now();
        due = Math.max(due, now + lag + (2 * Math.random() - 1) * jitter);
        setTimeout(() => { if (epoch === generation) handler(data); }, due - now);
    };
}

function paintTile(tile, color) {
    const index = Art.tileIndex(color);
    if (tile.index === index) return;
    tile.index = index;
    layer.dirty = true;
}

function touchTile(sprite, tile) {
    const p = sprite.data;
    const contacts = players[p.id].contacts;
    if (contacts.has(tile)) return true;
    contacts.add(tile);
    if (tile.index !== Art.tileIndex(p.color)) {
        paintTile(tile, p.color);
        if (!p.bot) ui.sound('paint');
        if (lesson) {
            p.score++;
            ui.lesson(lesson, p);
        }
    }
    // A rival's capture may still be in flight even if the color looks right.
    if (!lesson) send('paint', { index: tile.y * map.width + tile.x, round: room.round, bot: p.bot ? p.id : undefined });
    return true;
}

function update() {
    if (!player) return;
    const now = performance.now();
    if (!lesson) {
        if (room.deadline) ui.timer(Math.max(0, Math.ceil((roundEnd - now) / 1000)), room.phase);
        if (room.phase !== 'playing') return;
    }
    for (const p of Object.values(players)) {
        if (!p.simulated) {
            p.updateRemote(now);
            continue;
        }
        game.physics.arcade.collide(p.sprite, layer);
        p.releaseContacts();
        const keys = p.bot ? p.bot.input(p.sprite.body, now) : ui.keys(cursors);
        const jumping = keys.up.isDown && p.sprite.body.onFloor();
        if (!p.bot && jumping) ui.sound('jump');
        const state = p.updateLocal(keys, now);
        if (lesson) {
            const moved = Math.abs(p.sprite.x - 260) > 30;
            if ((!lesson.moved && moved) || (!lesson.jumped && jumping)) {
                if (moved) lesson.moved = true;
                if (jumping) lesson.jumped = true;
                ui.lesson(lesson, p.data);
            }
        } else if (state) {
            state.round = room.round;
            if (p.bot) state.bot = p.data.id;
            p.lastSent = state;
            send('update_moves', state);
        }
    }
}

// Keep inspector readings independent from the server's snapshot.
function readClientState() {
    const state = { players: {}, tiles: {}, phase: lesson ? 'tutorial' : room?.phase, round: room?.round };
    for (const [id, p] of Object.entries(players)) {
        const samples = p.movement.samples;
        const last = p.simulated ? p.lastSent : samples[samples.length - 1];
        const { color, name, slot, score, bot } = p.data;
        const entry = state.players[id] = {
            id, color, name, slot, score, bot, local: p === player,
            x: p.sprite.x, y: p.sprite.y, direction: p.direction,
            t: last ? last.t : p.data.t
        };
        if (p.simulated) {
            entry.vx = p.sprite.body.velocity.x;
            entry.vy = p.sprite.body.velocity.y;
            entry.input = {};
            const keys = p.bot ? p.bot.keys : ui.keys(cursors);
            for (const key of ['left', 'up', 'down', 'right']) entry.input[key] = !!keys[key].isDown;
            entry.lastSent = last;
        } else {
            entry.vx = last?.vx;
            entry.vy = last?.vy;
            entry.buffer = samples.slice();
        }
    }
    layer.layer.data.forEach(row => row.forEach(tile => {
        if (tile.index > 1) state.tiles[tile.y * map.width + tile.x] = Art.tileColors[tile.index - 1];
    }));
    return state;
}

function render() {
    if (showPhysics && player) game.debug.bodyInfo(player.sprite, 140, 100);
}
