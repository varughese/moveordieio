const test = require('node:test');
const assert = require('node:assert/strict');
const Powerups = require('../public/powerups');
const Arenas = require('../public/maps');

function player(id, x, team = null) {
    const p = { id, x, y: 746, team };
    Powerups.reset(p);
    return p;
}

test('passive pickups coexist with one held weapon, expire and reset', () => {
    const p = player('runner', 350);
    const replica = structuredClone(p);
    for (const kind of ['burst', 'speed', 'shield']) {
        const gear = Powerups.collect(p, kind, 100);
        assert.ok(gear);
        Powerups.apply({ runner: replica }, { collected: p.id, gear });
        assert.deepEqual(replica, p);
        assert.notEqual(Powerups.roll(kind), kind);
    }
    assert.equal(Powerups.collect(p, 'freeze', 200), undefined);
    assert.equal(Powerups.collect(p, 'unknown', 200), undefined);
    assert.equal(p.weapon, 'burst');
    assert.equal(Powerups.speed(p, 6099), 1.4);
    assert.equal(Powerups.speed(p, 6100), 1);
    Powerups.reset(p);
    assert.deepEqual(p, player('runner', 350));
});

test('goo skips teammates, slows a rival, and can be cleaned off by boots or a shield', () => {
    const a = player('a', 200, 0);
    const b = player('b', 330, 0);
    const c = player('c', 480, 1);
    const players = { a, b, c };
    const ground = Arenas.ground('classic');
    Powerups.collect(a, 'goo', 100);
    assert.equal(Powerups.fire(a, 0, players, ground, 100), undefined);
    const client = structuredClone(players);
    const shot = Powerups.fire(a, 1, players, ground, 150);
    assert.equal(shot.slow.id, 'c');
    assert.equal(b.slowUntil, 0);
    assert.equal(Powerups.speed(c, 3149), .5);
    assert.equal(Powerups.speed(c, 3150), 1);
    assert.equal(Powerups.fire(a, 1, players, ground, 151), undefined);
    Powerups.apply(client, shot);
    assert.deepEqual(client, players);
    Powerups.collect(c, 'speed', 200);
    assert.equal(Powerups.speed(c, 201), 1.4);
    Powerups.collect(a, 'goo', 220);
    Powerups.fire(a, 1, players, ground, 230);
    assert.equal(Powerups.speed(c, 240), .5);
    Powerups.collect(c, 'shield', 250);
    assert.equal(Powerups.speed(c, 260), 1.4);
});

test('the shield absorbs both guns until expiry and frozen players cannot act', () => {
    const a = player('a', 240);
    const b = player('b', 680);
    const players = { a, b };
    const ground = Arenas.ground('classic');
    Powerups.collect(b, 'shield', 100);
    for (const kind of ['freeze', 'goo']) {
        Powerups.collect(a, kind, 7000);
        assert.equal(Powerups.fire(a, 1, players, ground, 7099).blocked, 'b');
        assert.equal(a.armed, false);
        assert.equal(b.frozenUntil, 0);
        assert.equal(b.slowUntil, 0);
    }
    Powerups.collect(a, 'freeze', 7100);
    Powerups.collect(b, 'burst', 7100);
    const replica = structuredClone(players);
    const shot = Powerups.fire(a, 1, players, ground, 7100);
    assert.equal(shot.freeze.frozenUntil, 9100);
    Powerups.apply(replica, shot);
    assert.deepEqual(replica, players);
    assert.equal(Powerups.fire(b, -1, players, ground, 8000), undefined);
    assert.equal(Powerups.collect(b, 'speed', 8000), undefined);
    assert.equal(b.armed, true);
});

test('paint bombs only try nearby playable faces, closest first, and stop at eight scored captures', () => {
    const p = player('a', 813);
    p.y = 279;
    const ground = Arenas.ground('switchback');
    Powerups.collect(p, 'burst', 100);
    const attempts = [];
    const event = Powerups.fire(p, 1, { a: p }, ground, 110, index => {
        attempts.push(index);
        // Simulate the match skipping two tiles the player already owns.
        return attempts.length > 2 ? { index } : undefined;
    });
    assert.equal(event.paints.length, 8);
    assert.equal(p.armed, false);
    assert.deepEqual(event.paints.map(c => c.index), attempts.slice(2));
    const distances = attempts.map(i => Math.hypot(i % 27 * 62 + 31 - p.x - 24, Math.floor(i / 27) * 62 + 31 - p.y - 30));
    assert.deepEqual(distances, [...distances].sort((a, b) => a - b));
    assert.ok(distances.at(-1) <= Powerups.burstRadius);
    for (const arena of Arenas.list) {
        const tiles = Arenas.ground(arena.id);
        const nearWall = Powerups.burstTiles(player('wall', 126), tiles);
        assert.ok(nearWall.length > 0);
        assert.ok(nearWall.every(i => tiles[i] && i % 27 > 0 && i < 14 * 27));
    }
});

test('a host-fired bot bomb uses the selected arena and normal score transfers', () => {
    const Match = require('../match');
    const game = new Match();
    game.join('host');
    game.join('guest');
    game.setMap('host', 'switchback');
    game.setWeapons('host', true);
    game.changeBot('host', 3);
    game.start('host', 0);
    game.advance(3000);
    const bot = Object.values(game.players).find(p => p.bot);
    Object.assign(bot, { x: 813, y: 279 });
    game.pickup = { x: 837, y: 309, kind: 'burst' };
    const pickup = game.collect(bot.id, 3100);
    assert.equal(pickup.gear.weapon, 'burst');
    const round = game.round;
    const index = 3 * 27 + 13;
    game.paint('guest', { index, round }, 3150);
    const request = { bot: bot.id, direction: -1, round };
    assert.equal(game.fire('guest', request, 3160), undefined);
    const shot = game.fire('host', request, 3200);
    assert.equal(shot.kind, 'burst');
    assert.equal(shot.paints.length, 8);
    assert.deepEqual(shot.paints.find(c => c.index === index).previous, { id: 'guest', score: 0 });
    assert.equal(game.players.guest.score, 0);
    assert.equal(bot.score, 8);
    assert.equal(game.fire('host', request, 3300), undefined);
    assert.equal(Object.values(game.tiles).every(color => color === bot.color), true);
});
