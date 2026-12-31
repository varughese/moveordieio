const test = require('node:test');
const assert = require('node:assert/strict');
const Match = require('../match');

function room() {
    const m = new Match();
    m.join('a');
    m.join('b');
    return m;
}

test('only the host controls a synchronized round and valid duration', () => {
    const m = room();
    assert.equal(m.start('b', 0), false);
    assert.equal(m.configure('b', 60), false);
    assert.equal(m.configure('a', 5), false);
    assert.equal(m.duration, 30);
    assert.equal(m.rename('b', '   '), false);
    assert.equal(m.rename('b', '  Ace  '), true);
    assert.equal(m.players.b.name, 'Ace');
    m.start('a', 100);
    assert.equal(m.start('a', 200), false);
    assert.equal(m.configure('a', 90), false);
    assert.equal(m.advance(3099), false);
    assert.equal(m.phase, 'countdown');
    assert.equal(m.paint('a', { index: 0, round: 1 }, 3099), undefined);
    assert.equal(m.advance(3100), true);
    assert.equal(m.phase, 'playing');
    assert.equal(m.deadline, 33100);
    assert.equal(m.paint('a', { index: 0, round: 1 }, 33100), undefined);
    assert.equal(m.advance(33100), true);
    assert.equal(m.phase, 'results');
    assert.equal(m.lobby('b'), false);
    assert.equal(m.lobby('a'), true);
    assert.equal(m.deadline, 0);
    assert.equal(m.phase, 'lobby');
});

test('last touch transfers one point, results freeze and rematches reset', () => {
    const m = room();
    assert.equal(m.configure('a', 60), true);
    m.start('a', 0);
    m.advance(3000);
    const tile = { index: 0, round: 1 };
    assert.equal(m.paint('a', tile, 4000).score, 1);
    assert.equal(m.paint('a', tile, 4100), undefined);
    assert.equal(m.paint('b', { index: 30, round: 1 }, 4150), undefined);
    assert.deepEqual(m.paint('b', tile, 4200).previous, { id: 'a', score: 0 });
    assert.equal(m.tiles[0], 'yellow');
    assert.equal(m.players.a.score, 0);
    assert.equal(m.paint('b', tile, 4201), undefined);
    assert.deepEqual(m.paint('a', tile, 4250).previous, { id: 'b', score: 0 });
    assert.equal(m.players.b.score, 0);
    assert.equal(m.players.a.score, 1);
    assert.equal(m.paint('b', { index: 2, round: 1 }, 4260).score, 1);
    assert.equal(m.paint('b', { index: 1, round: 1 }, 4300).score, 2);
    m.advance(63000);
    assert.equal(m.results[0].id, 'b');
    assert.equal(m.paint('a', tile, 64000), undefined);
    m.leave('b');
    assert.equal(m.results[0].score, 2);
    assert.deepEqual(m.tiles, { 0: 'blue' });
    m.join('c');
    assert.equal(m.players.c.score, 0);
    m.start('a', 65000);
    m.advance(68000);
    assert.equal(m.round, 2);
    assert.equal(m.deadline, 128000);
    assert.equal(m.paint('a', tile, 69000), undefined);
    assert.deepEqual(m.tiles, {});
    assert.deepEqual(m.results, []);
    assert.equal(m.players.a.score, 0);
    assert.equal(m.paint('a', { index: 0, round: 2 }, 70000).score, 1);
});

test('only the host controls bots and human positions cannot be overridden', () => {
    const m = room();
    assert.equal(m.changeBot('b', 2), false);
    assert.equal(m.changeBot('a', 1), false);
    assert.equal(m.changeBot('a', 2), true);
    assert.equal(m.changeBot('a', 2), true);
    m.changeBot('a', 3);
    const bot = Object.values(m.players).find(p => p.bot);
    m.start('a', 0);
    assert.equal(m.changeBot('a', 3), false);
    m.advance(3000);
    const move = { round: 1, bot: bot.id, t: 200, x: 444, y: 746, vx: 0, vy: 0, direction: 0 };
    assert.equal(m.move('b', move, 3100), undefined);
    assert.equal(m.move('a', { ...move, bot: 'b' }, 3100), undefined);
    assert.equal(m.move('a', move, 3100).id, bot.id);
    const paint = { round: 1, bot: bot.id, index: 0 };
    assert.equal(m.paint('b', paint, 3200), undefined);
    assert.equal(m.paint('a', paint, 3200).color, 'pink');
    m.leave('a');
    assert.equal(m.host, 'b');
    assert.equal(m.move('b', { ...move, t: 50 }, 3300).id, bot.id);
    assert.equal(m.paint('b', { ...paint, index: 1 }, 3300).score, 2);
    m.leave('b');
    assert.deepEqual(m, new Match());
});

test('leaving transfers host, clears tiles and preserves a tied result', () => {
    const m = room();
    m.start('a', 0);
    m.advance(3000);
    m.paint('a', { round: 1, index: 0 }, 3100);
    m.leave('a');
    assert.equal(m.host, 'b');
    assert.deepEqual(m.tiles, {});
    m.join('c');
    m.advance(63000);
    assert.deepEqual(m.results.map(p => p.score), [0, 0]);
    m.leave('b');
    m.leave('c');
    assert.deepEqual(m, new Match());
});
