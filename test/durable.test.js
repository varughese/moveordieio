const test = require('node:test');
const assert = require('node:assert/strict');
const setup = require('../test-support/worker');

test('Durable Object lobbies isolate games and resume players after a restart', { timeout: 20000 }, async t => {
    const { boot, stop, connect, fetch } = await setup(t);
    assert.equal((await fetch('/')).status, 200);
    assert.equal((await fetch('/ws')).status, 426);
    await connect('000000').next('lobby_missing');
    const a = connect(undefined, undefined, 'Snow');
    const [host, lobby] = await Promise.all([a.next('welcome'), a.next('room')]);
    assert.match(host.code, /^[A-Z2-9]{6}$/);
    assert.equal(lobby.host, host.id);
    assert.equal(lobby.players[host.id].name, 'Snow');
    assert.equal(JSON.stringify(lobby).includes(host.token), false);

    // Copying the link (or duplicating a live tab) cannot replace the host.
    const b = connect(host.code.toLowerCase(), host.token);
    const [friend, joined] = await Promise.all([b.next('welcome'), a.next('room')]);
    assert.notEqual(friend.id, host.id);
    assert.notEqual(friend.token, host.token);
    assert.equal(joined.host, host.id);
    const other = connect();
    const [otherLobby] = await Promise.all([other.next('welcome'), other.next('room')]);
    assert.notEqual(otherLobby.code, host.code);
    const leaked = [];
    for (const event of ['room', 'chat', 'weapon', 'paint', 'update_moves']) {
        other.messages.on(event, () => leaked.push(event));
    }

    a.send('chat', 'Hello');
    assert.equal((await b.next('chat')).name, 'Snow');
    a.send('map', 'crown');
    assert.equal((await b.next('room')).map, 'crown');
    a.send('mode', 'duos');
    assert.equal((await b.next('room')).mode, 'duos');
    a.send('weapons', true);
    assert.equal((await b.next('room')).weapons, true);
    a.send('start');
    assert.equal((await b.next('room')).phase, 'countdown');
    const game = await b.next('room');
    assert.equal(game.phase, 'playing');
    const move = { round: game.round, t: 9000, direction: 1, x: 220, y: 123, vx: 100, vy: 0 };
    a.send('update_moves', move);
    assert.equal((await b.next('update_moves')).id, host.id);
    a.send('paint', { round: game.round, index: 0 });
    assert.equal((await b.next('paint')).score, 1);
    const drop = await b.next('weapon');
    assert.equal(drop.round, game.round);
    assert.deepEqual(leaked, []);

    // Recreate the runtime on the same temporary SQLite storage. The
    // membership deadline and server clock survive, as do scores and gear.
    await stop();
    await boot();
    const rejoined = connect(host.code, host.token);
    const [session, restored, history] = await Promise.all([
        rejoined.next('welcome'), rejoined.next('room'), rejoined.next('chat_history')
    ]);
    assert.equal(session.id, host.id);
    assert.equal(restored.players[host.id].score, 1);
    assert.equal(restored.players[host.id].x, move.x);
    assert.equal(restored.players[host.id].t, -1);
    assert.equal(restored.players[host.id].revision, 1);
    assert.equal(restored.deadline, game.deadline);
    assert.equal(restored.map, 'crown');
    assert.equal(restored.mode, 'duos');
    assert.deepEqual(restored.pickup, drop.pickup);
    assert.equal(history[0].text, 'Hello');
    rejoined.send('debug_snapshot', 12);
    const debug = await rejoined.next('debug_snapshot');
    assert.equal(debug.request, 12);
    assert.equal(JSON.stringify(debug).includes(host.token), false);
    const peer = connect(host.code, friend.token);
    assert.equal((await peer.next('welcome')).id, friend.id);
    rejoined.send('update_moves', { ...move, t: 1 });
    assert.equal((await peer.next('update_moves')).state.t, 1);
    rejoined.send('leave');
    const remaining = await peer.next('room');
    assert.equal(remaining.host, friend.id);
    assert.equal(remaining.players[host.id], undefined);
});
