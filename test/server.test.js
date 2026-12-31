const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const connect = require('socket.io-client');
const server = require('../server');

test('multiplayer relay, shared board, late join and slot reuse', { timeout: 5000 }, async t => {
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
    await once(a, 'new_player');
    const b = join();
    await once(b, 'new_player');

    const state = { t: 200, x: 325, y: 262, vx: 0, vy: 0, direction: 0 };
    const move = once(b, 'update_moves');
    a.emit('update_moves', state);
    assert.deepEqual(await move, [{ id: a.id, state }]);
    a.emit('update_moves', { ...state, x: 275, t: 100 });

    const painted = once(b, 'paint');
    a.emit('paint', 0);
    assert.deepEqual(await painted, [{ index: 0, color: 'blue', score: 1 }]);
    a.emit('paint', 0);
    a.emit('paint', -1);
    // Acknowledge only after the server has handled the previous events.
    await new Promise(resolve => a.emit('latency_check', resolve));

    // A snapshot is private to the requester and contains persisted fields
    // only, including the latest accepted position after rejecting a stale one.
    let leaked = false;
    b.on('debug_snapshot', () => { leaked = true; });
    const snapshot = once(a, 'debug_snapshot');
    a.emit('debug_snapshot', 42);
    const [stored] = await snapshot;
    assert.equal(stored.request, 42);
    assert.deepEqual(stored.players[a.id], { id: a.id, color: 'blue', x: 325, y: 262, t: 200 });
    assert.deepEqual(stored.tiles, { 0: 'blue' });
    assert.equal(stored.score, 1);
    await new Promise(resolve => b.emit('latency_check', resolve));
    assert.equal(leaked, false);

    const c = join();
    const board = once(c, 'board');
    const roster = once(c, 'new_player');
    assert.deepEqual(await board, [{ tiles: { 0: 'blue' }, score: 1 }]);
    assert.equal((await roster)[0][a.id].x, state.x);

    const d = join();
    await once(d, 'new_player');
    await once(join(), 'game_full');
    const left = once(a, 'lost_player');
    b.disconnect();
    await left;
    const replacement = join();
    const [players] = await once(replacement, 'new_player');
    assert.equal(players[replacement.id].color, 'yellow');
    assert.equal(new Set(Object.values(players).map(p => p.color)).size, 4);
});
