const test = require('node:test');
const assert = require('node:assert/strict');
const Match = require('../match');
const map = require('../public/assets/maps/map_01.json');

function game(enabled = true) {
    const match = new Match();
    match.join('a');
    match.join('b');
    assert.equal(match.weapons, false);
    assert.equal(match.setWeapons('b', true), false);
    assert.equal(match.setWeapons('a', 'on'), false);
    if (enabled) assert.equal(match.setWeapons('a', true), true);
    match.configure('a', 60); // Allow enough time for five drops at the longest interval.
    match.start('a', 0);
    match.advance(3000);
    assert.equal(match.setWeapons('a', !enabled), false);
    return match;
}

test('drops require host opt-in, use open floor and stop outside the round', () => {
    const disabled = game(false);
    assert.equal(disabled.drop(5000), undefined);
    assert.equal(disabled.nextDrop, 0);
    const match = game();
    assert.equal(match.drop(4999), undefined);
    let previous;
    for (let i = 0; i < 5; i++) {
        const now = match.nextDrop;
        const { pickup } = match.drop(now);
        assert.notDeepEqual(pickup, previous);
        const col = (pickup.x - 31) / 62;
        const row = (pickup.y + 30) / 62;
        assert.ok(col >= 2 && col <= 24);
        assert.equal(map.layers[0].data[row * map.width + col], 1);
        assert.equal(map.layers[0].data[(row - 1) * map.width + col], 0);
        assert.ok(match.nextDrop - now >= 6000 && match.nextDrop - now <= 10000);
        previous = pickup;
    }
    match.advance(63000);
    assert.equal(match.nextDrop, 0);
    assert.equal(match.pickup, null);
    assert.equal(match.drop(64000), undefined);
});

test('a single pickup arms one shooter, a hit freezes only the nearest opponent for two seconds', () => {
    const m = game();
    m.join('c');
    const { pickup } = m.drop(5000);
    pickup.kind = 'freeze';
    assert.equal(m.collect('a', 5010), undefined);
    Object.assign(m.players.a, { x: pickup.x - 24, y: pickup.y - 30 });
    assert.equal(m.collect('a', 5020).collected, 'a');
    assert.equal(m.collect('b', 5020), undefined);
    assert.equal(m.pickup, null);
    Object.assign(m.players.a, { x: 220, y: 746 });
    Object.assign(m.players.b, { x: 830, y: 746 });
    Object.assign(m.players.c, { x: 500, y: 746, armed: true });
    const fire = { round: 1, direction: 1 };
    assert.equal(m.fire('a', { ...fire, round: 0 }, 5100), undefined);
    assert.equal(m.fire('a', { ...fire, direction: 0 }, 5100), undefined);
    assert.equal(m.fire('a', fire, 5100).freeze.id, 'c');
    assert.equal(m.players.b.frozenUntil, 0);
    assert.equal(m.fire('a', fire, 5100), undefined);
    assert.equal(m.fire('c', fire, 6000), undefined);
    const move = { round: 1, t: 80, x: 510, y: 746, vx: 0, vy: 0, direction: 0 };
    assert.equal(m.move('c', move, 7099), undefined);
    assert.equal(m.paint('c', { round: 1, index: 0 }, 7099), undefined);
    assert.equal(m.move('c', move, 7100).id, 'c');
    assert.equal(m.paint('c', { round: 1, index: 0 }, 7100).score, 1);
    assert.equal(m.fire('c', fire, 7100).freeze.id, 'b');
    m.lobby('a');
    assert.equal(m.players.b.frozenUntil, 0);
    assert.equal(m.weapons, true);
    assert.equal(m.nextDrop, 0);
});

test('platforms block freeze rays, and only the current host can fire for a bot', () => {
    const m = game();
    m.lobby('a');
    m.changeBot('a', 2);
    const bot = Object.values(m.players).find(p => p.bot);
    m.start('a', 6000);
    m.advance(9000);
    Object.assign(bot, { x: 1060, y: 559, armed: true });
    Object.assign(m.players.a, { x: 540, y: 559 });
    const shot = { round: 2, direction: -1, bot: bot.id };
    assert.equal(m.fire('b', shot, 9010), undefined);
    const blocked = m.fire('a', shot, 9010);
    assert.equal(blocked.beam.endX, 14 * 62);
    assert.equal(blocked.freeze, undefined);
    assert.equal(bot.armed, false);
    m.leave('a');
    bot.armed = true;
    Object.assign(m.players.b, { x: 945, y: 559 });
    assert.equal(m.fire('b', shot, 9500).freeze.id, 'b');
});
