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
var joinFailure;
var pickupSprite, activeMap;

function preload() {
    game.stage.disableVisibilityChange = true;
    game.load.tilemap('map_basic', 'assets/maps/map_01.json', null, Phaser.Tilemap.TILED_JSON);
    game.scale.scaleMode = Phaser.ScaleManager.SHOW_ALL;
}

function create() {
    // Phaser 2.6 otherwise advances just 1/60 s per rendered frame. Let it
    // catch up (at most three steps) so a 30 Hz screen doesn't halve speed.
    game.forceSingleUpdate = false;
    game.physics.startSystem(Phaser.Physics.ARCADE);
    Art.load(game);
    GearArt.load(game);
    map = game.add.tilemap('map_basic');
    map.addTilesetImage('map_basic', 'tiles');
    layer = map.createLayer('ground');
    map.setCollisionBetween(1, Art.tileColors.length);
    layer.resizeWorld();
    pickupSprite = game.add.sprite(0, 0, 'pickup');
    pickupSprite.anchor.set(.5);
    pickupSprite.visible = false;
    map.setTileIndexCallback(Art.tileColors.map((_, i) => i + 1), touchTile, this);
    cursors = game.input.keyboard.createCursorKeys();

    socket = new GameConnection(options.get('room'));
    inspector = createInspector(game, socket, { open: options.has('debug'), lag, jitter }, readClientState);
    const chat = createChat(socket);
    ui = createUI(send, startTutorial, exitTutorial, () => fire(player), chat);
    socket.on('weapon', applyWeapon);
    socket.on('room', next => {
        const changed = room?.code !== next.code;
        if (changed) {
            // Reconnect and reload into the same lobby, including after switching.
            const url = new URL(location.href);
            url.searchParams.set('room', next.code);
            history.replaceState(null, '', url);
            chat.reset(next.code);
        }
        const reset = changed || next.map !== room.map || next.round !== room.round || next.phase === 'lobby';
        if (next.phase === 'playing' && (reset || room.phase !== 'playing')) alignPhysicsClock();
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
        chat.close();
        ui.status(joinFailure || 'Reconnecting…', !!joinFailure);
    });
    socket.on('connect_error', () => ui.status(socket.id ? 'Reconnecting…' : 'Connecting…', true));
    socket.on('join_failed', () => ui.joinError('Could not connect. Try again.'));
    function rejected(message) {
        if (room) return ui.joinError(message);
        joinFailure = message;
        ui.status(message, true);
    }
    socket.on('game_full', () => rejected('That lobby is full.'));
    socket.on('lobby_missing', () => rejected('Lobby not found. Check the code or try again.'));
    socket.on('update_moves', simulateLag(data => {
        const remote = players[data.id];
        if (!lesson && remote && !remote.simulated && !remote.frozen && room.phase === 'playing' && data.state.round === room.round) {
            remote.movement.push(data.state, performance.now());
        }
    }));
    socket.on('paint', applyPaint);
}

function applyPaint(data) {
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
}

function fire(p) {
    if (!p?.data.armed || p.frozen || lesson || room.phase !== 'playing') return;
    send('fire', { round: room.round, direction: p.facing, bot: p.data.bot ? p.data.id : undefined });
}

function applyWeapon(event) {
    if (!room || event.round !== room.round || room.phase !== 'playing') return;
    if ('pickup' in event) room.pickup = event.pickup;
    Powerups.apply(room.players, event);
    if (event.collected === socket.id) ui.sound('pickup');
    if (!event.beam) return;
    if (event.freeze && players[event.freeze.id]?.simulated) resetTiles(room.tiles);
    for (const change of event.paints || []) applyPaint(change);
    ui.sound('fire');
    GearArt.shot(game, event);
}

function clearPlayers() {
    generation++;
    Object.values(players).forEach(p => p.sprite.destroy());
    players = {};
    player = null;
    pickupSprite.visible = false;
}

function syncWorld(reset, handoff) {
    if (reset) clearPlayers();
    loadArena(room.map);
    if (handoff || Object.keys(players).some(id => players[id].data.revision !== room.players[id]?.revision)) generation++;
    Object.keys(players).forEach(id => {
        if (!room.players[id] || players[id].data.revision !== room.players[id].revision || (handoff && players[id].data.bot)) {
            players[id].sprite.destroy();
            delete players[id];
        }
    });
    Object.values(room.players).forEach(data => {
        const simulated = data.id === socket.id || (data.bot && room.host === socket.id);
        const p = players[data.id] || new Player(game, data, simulated);
        players[data.id] = p;
        p.data = p.sprite.data = data;
        if (p.bot) p.bot.setTeam(data, room.players);
        if (p.simulated) p.sprite.body.enable = room.phase === 'playing';
        if (room.phase === 'results') {
            for (const key of ['gun', 'ice', 'bubble', 'slime', 'jets']) if (p[key]) p[key].visible = false;
            p.sprite.position.set(data.x, data.y);
            p.animate(0);
        }
    });
    player = players[socket.id];
    pickupSprite.visible = !!room.pickup;
    if (room.phase !== 'playing') ui.showFire(false);
    resetTiles(room.tiles);
}

function loadArena(id) {
    if (id === activeMap) return;
    activeMap = id;
    const ground = Arenas.ground(id);
    layer.layer.data.forEach(row => row.forEach(tile => {
        const solid = ground[tile.y * map.width + tile.x];
        tile.index = solid ? 1 : -1;
        if (solid) tile.setCollision(true, true, true, true);
        else tile.resetCollision();
    }));
    map.calculateFaces(0);
    layer.dirty = true;
}

function resetTiles(tiles) {
    layer.layer.data.forEach(row => row.forEach(tile => {
        if (tile.index > 0) tile.index = Art.tileIndex(tiles[tile.y * map.width + tile.x]);
    }));
    layer.dirty = true;
}

// Phaser 2.6 floors frame timestamps to integer milliseconds. Start each
// round midway through a step so 16/17 ms frames don't alternate 0 and 2 steps.
function alignPhysicsClock() {
    game._deltaTime = 500 / game.time.desiredFps;
    game._spiraling = 0;
}

function startTutorial() {
    if (!room || room.phase !== 'lobby') return;
    alignPhysicsClock();
    clearPlayers();
    loadArena('classic');
    const data = { ...room.players[socket.id], team: null, x: 260, y: 140, score: 0 };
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
    if (game.time.advancedTiming) inspector.step();
    if (!player) return;
    const now = performance.now();
    const serverTime = room.deadline - (roundEnd - now);
    if (!lesson) {
        if (room.deadline) ui.timer(Math.max(0, Math.ceil((roundEnd - now) / 1000)), room.phase);
        if (room.phase !== 'playing') return;
        if (room.weapons) {
            pickupSprite.visible = !!room.pickup;
            if (room.pickup) {
                GearArt.pickup(pickupSprite, room.pickup.kind);
                pickupSprite.position.set(room.pickup.x, room.pickup.y + 5 * Math.sin(now / 180));
                pickupSprite.angle = 7 * Math.sin(now / 300);
            }
            for (const p of Object.values(players)) p.updateGear(serverTime);
            ui.showGear(player.data, serverTime);
        }
    }
    for (const p of Object.values(players)) {
        if (p.frozen) continue;
        if (!p.simulated) {
            p.updateRemote(now);
            continue;
        }
        game.physics.arcade.collide(p.sprite, layer);
        p.releaseContacts();
        const drop = room.pickup;
        const eligible = drop && (!p.data.armed || !Powerups.items[drop.kind].weapon);
        const keys = p.bot ? p.bot.input(p.sprite.body, now, eligible ? drop : null) : ui.keys(cursors);
        p.lastInput = keys;
        const jumping = keys.up.isDown && p.sprite.body.onFloor();
        if (!p.bot && jumping) ui.sound('jump');
        const state = p.updateLocal(keys, now, serverTime);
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
        if (p.bot && p.data.armed && p.bot.aim(p, players, now, serverTime)) fire(p);
    }
}

// Keep inspector readings independent from the server's snapshot.
function readClientState() {
    const state = { players: {}, tiles: {}, code: room?.code, phase: lesson ? 'tutorial' : room?.phase, round: room?.round,
        map: room?.map, mode: room?.mode, weapons: room?.weapons, pickup: room?.pickup };
    for (const [id, p] of Object.entries(players)) {
        const samples = p.movement.samples;
        const last = p.simulated ? p.lastSent : samples[samples.length - 1];
        const { color, name, slot, score, bot } = p.data;
        const entry = state.players[id] = {
            id, color, name, slot, score, bot, local: p === player, team: p.data.team, armed: p.data.armed,
            weapon: p.data.weapon, frozenUntil: p.data.frozenUntil, slowUntil: p.data.slowUntil,
            shieldUntil: p.data.shieldUntil, speedUntil: p.data.speedUntil,
            x: p.sprite.x, y: p.sprite.y, direction: p.direction,
            t: last ? last.t : p.data.t
        };
        if (p.simulated) {
            entry.vx = p.sprite.body.velocity.x;
            entry.vy = p.sprite.body.velocity.y;
            entry.input = {};
            // Inspect the last simulated input without consuming a queued tap.
            for (const key of ['left', 'up', 'down', 'right']) entry.input[key] = !!p.lastInput?.[key].isDown;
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
    // In Phaser 2.6, a 1, 2, 3 step sequence can look like overload even
    // at a steady 30 FPS. Keep the next frame if we're within the step cap.
    if (game._spiraling > 1 && game.time.elapsed < 3000 / game.time.desiredFps) {
        game._spiraling = 0;
    }
    if (showPhysics && player) game.debug.bodyInfo(player.sprite, 140, 100);
}
