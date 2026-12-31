const test = require('node:test');
const assert = require('node:assert/strict');
const setup = require('../test-support/worker');

test('lobby, live relay, private snapshots, late join and slot reuse', { timeout: 20000 }, async t => {
    const { connect } = await setup(t);
    const a = connect();
    const [host, lobby] = await Promise.all([a.next('welcome'), a.next('room')]);
    assert.equal(lobby.host, host.id);
    assert.match(lobby.code, /^[A-Z2-9]{6}$/);
    const other = connect();
    const separate = await other.next('room');
    assert.notEqual(separate.code, lobby.code);
    const unrelated = [];
    for (const event of ['room', 'paint', 'update_moves', 'weapon', 'chat']) {
        other.messages.on(event, () => unrelated.push(event));
    }
    const b = connect(lobby.code.toLowerCase());
    const [guest] = await Promise.all([b.next('welcome'), b.next('room')]);
    b.send('map', 'chimes');
    b.send('mode', 'solo');
    b.send('start');
    b.send('latency_check', 1);
    assert.equal(await b.next('latency_check'), 1);
    a.send('weapons', true);
    const settings = await b.next('room');
    assert.equal(settings.weapons, true);
    assert.equal(settings.map, 'classic');
    assert.equal(settings.mode, 'ffa');
    assert.equal(settings.phase, 'lobby');
    a.send('start');
    assert.equal((await b.next('room')).phase, 'countdown');
    const game = await b.next('room');
    assert.equal(game.phase, 'playing');
    const drop = Promise.all([a.next('weapon'), b.next('weapon')]);

    // Stay clear of all possible pickup locations until the drop arrives.
    const state = { round: game.round, t: 200, x: 325, y: 110, vx: 0, vy: 0, direction: 0 };
    a.send('update_moves', state);
    assert.deepEqual(await b.next('update_moves'), { id: host.id, state });
    a.send('update_moves', { ...state, x: 275, t: 100 });
    const painted = Promise.all([a.next('paint'), b.next('paint')]);
    a.send('paint', { round: game.round, index: 0 });
    assert.deepEqual((await painted)[1], { id: host.id, color: 'blue', score: 1, index: 0, round: game.round });
    const steal = Promise.all([a.next('paint'), b.next('paint')]);
    b.send('paint', { round: game.round, index: 0 });
    const [change, echo] = await steal;
    assert.deepEqual(change, echo);
    assert.deepEqual(change.previous, { id: host.id, score: 0 });
    assert.equal(change.score, 1);

    let leaked = false;
    b.messages.on('debug_snapshot', () => { leaked = true; });
    a.send('debug_snapshot', 42);
    const stored = await a.next('debug_snapshot');
    assert.equal(stored.request, 42);
    assert.equal(stored.code, lobby.code);
    assert.equal(stored.players[host.id].x, 325);
    assert.equal(stored.players[host.id].score, 0);
    assert.equal(stored.players[guest.id].score, 1);
    assert.equal(stored.players[host.id].vx, undefined);
    assert.deepEqual(stored.tiles, { 0: 'yellow' });
    b.send('latency_check', 2);
    assert.equal(await b.next('latency_check'), 2);
    assert.equal(leaked, false);

    const late = await connect(lobby.code).next('room');
    assert.deepEqual(late.tiles, stored.tiles);
    assert.equal(late.deadline, game.deadline);
    assert.equal(late.players[host.id].x, state.x);
    const [{ pickup }, otherDrop] = await drop;
    assert.deepEqual(otherDrop.pickup, pickup);
    a.send('update_moves', { ...state, t: 300, x: pickup.x - 24, y: pickup.y - 30 });
    const collected = await b.next('weapon');
    assert.equal(collected.collected, host.id);
    assert.equal(collected.kind, pickup.kind);
    if (collected.gear.armed) {
        a.send('fire', { round: game.round, direction: 1 });
        assert.equal((await b.next('weapon')).shooter, host.id);
    } else {
        assert.ok(collected.gear[pickup.kind + 'Until'] > game.now);
    }

    await connect(lobby.code).next('room');
    await connect(lobby.code).next('game_full');
    assert.deepEqual(unrelated, []);
    other.send('debug_snapshot', 10);
    const own = await other.next('debug_snapshot');
    assert.equal(own.code, separate.code);
    assert.equal(own.phase, 'lobby');
    assert.equal(own.weapons, false);
    assert.deepEqual(own.tiles, {});
    b.send('leave');
    const remaining = await a.next('room');
    assert.equal(remaining.players[guest.id], undefined);
    const replacement = connect(lobby.code);
    const [newcomer, { players }] = await Promise.all([replacement.next('welcome'), replacement.next('room')]);
    assert.equal(players[newcomer.id].color, 'yellow');
    assert.equal(new Set(Object.values(players).map(p => p.color)).size, 4);
});
