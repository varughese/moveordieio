const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const connect = require('socket.io-client');
const server = require('../api/game');

test('lobby, live relay, private snapshots, late join and slot reuse', { timeout: 10000 }, async t => {
    const clients = [];
    t.after(() => {
        clients.forEach(client => client.disconnect());
        server.close();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    function join() {
        const client = connect('http://127.0.0.1:' + server.address().port, {
            forceNew: true, reconnection: false, transports: ['websocket']
        });
        clients.push(client);
        return client;
    }

    const a = join();
    const [lobby] = await once(a, 'room');
    assert.equal(lobby.host, a.id);
    const b = join();
    await once(b, 'room');
    const settings = once(b, 'room');
    a.emit('weapons', true);
    assert.equal((await settings)[0].weapons, true);
    const room = once(b, 'room');
    a.emit('start');
    assert.equal((await room)[0].phase, 'countdown');
    const [game] = await once(b, 'room');
    assert.equal(game.phase, 'playing');
    const drop = Promise.all([once(a, 'weapon'), once(b, 'weapon')]);

    // Stay clear of all possible pickup locations until the drop arrives.
    const state = { round: game.round, t: 200, x: 325, y: 110, vx: 0, vy: 0, direction: 0 };
    const move = once(b, 'update_moves');
    a.emit('update_moves', state);
    assert.deepEqual(await move, [{ id: a.id, state }]);
    a.emit('update_moves', { ...state, x: 275, t: 100 });
    const painted = once(b, 'paint');
    a.emit('paint', { round: game.round, index: 0 });
    assert.deepEqual((await painted)[0], { id: a.id, color: 'blue', score: 1, index: 0, round: game.round });
    const steal = Promise.all([once(a, 'paint'), once(b, 'paint')]);
    b.emit('paint', { round: game.round, index: 0 });
    const [[change], [echo]] = await steal;
    assert.deepEqual(change, echo);
    assert.deepEqual(change.previous, { id: a.id, score: 0 });
    assert.equal(change.score, 1);

    let leaked = false;
    b.on('debug_snapshot', () => { leaked = true; });
    const snapshot = once(a, 'debug_snapshot');
    a.emit('debug_snapshot', 42);
    const [stored] = await snapshot;
    assert.equal(stored.request, 42);
    assert.equal(stored.players[a.id].x, 325);
    assert.equal(stored.players[a.id].score, 0);
    assert.equal(stored.players[b.id].score, 1);
    assert.equal(stored.players[a.id].vx, undefined);
    assert.deepEqual(stored.tiles, { 0: 'yellow' });
    await new Promise(resolve => b.emit('latency_check', resolve));
    assert.equal(leaked, false);

    const [late] = await once(join(), 'room');
    assert.deepEqual(late.tiles, stored.tiles);
    assert.equal(late.deadline, game.deadline);
    assert.equal(late.players[a.id].x, state.x);
    const [[{ pickup }], [otherDrop]] = await drop;
    assert.deepEqual(otherDrop.pickup, pickup);
    const collected = once(b, 'weapon');
    a.emit('update_moves', { ...state, t: 300, x: pickup.x - 24, y: pickup.y - 30 });
    assert.equal((await collected)[0].collected, a.id);
    const fired = once(b, 'weapon');
    a.emit('fire', { round: game.round, direction: 1 });
    assert.equal((await fired)[0].shooter, a.id);
    await once(join(), 'room');
    await once(join(), 'game_full');
    const left = once(a, 'room');
    b.disconnect();
    await left;
    const replacement = join();
    const [{ players }] = await once(replacement, 'room');
    assert.equal(players[replacement.id].color, 'yellow');
    assert.equal(new Set(Object.values(players).map(p => p.color)).size, 4);
});
