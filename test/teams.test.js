const test = require('node:test');
const assert = require('node:assert/strict');
const Teams = require('../public/teams');
const Powerups = require('../public/powerups');
const Match = require('../match');

function roster(...slots) {
    return Object.fromEntries(slots.map(slot => {
        const id = 'p' + slot;
        return [id, { id, slot, score: 0, bot: slot > 1, x: 200 + 100 * slot, y: 300 }];
    }));
}

test('Duos balances occupied slots regardless of join order, seat gaps or bots', () => {
    const players = roster(2, 0);
    Teams.assign(players, 'duos');
    assert.equal(players.p0.team, 'sky');
    assert.equal(players.p2.team, 'sun');
    Object.assign(players, roster(3, 1));
    Teams.assign(players, 'duos');
    assert.equal(players.p2.team, 'sky');
    assert.equal(players.p1.team, 'sun');
    assert.equal(players.p3.team, 'sun');
    Teams.assign(players, 'ffa');
    assert.ok(Object.values(players).every(p => p.team === null));
    assert.deepEqual(Teams.standings(Object.values(players), 'ffa'), []);
});

test('late arrivals fill vacancies while incumbent players keep their side until the next game', () => {
    const players = roster(0, 1, 2, 3);
    Teams.assign(players, 'duos');
    delete players.p0;
    Teams.assign(players, 'duos', 'p1', true);
    assert.equal(players.p1.team, 'sun');
    assert.equal(players.p2.team, 'sky');
    Object.assign(players, roster(0));
    Teams.assign(players, 'duos', 'p1', true);
    assert.equal(players.p0.team, 'sky');
    assert.equal(players.p3.team, 'sun');
});

test('One vs all isolates the host even after a handoff and keeps bots on the squad', () => {
    const players = roster(0, 1, 2, 3);
    Teams.assign(players, 'solo', 'p1');
    const results = Teams.standings(Object.values(players), 'solo');
    assert.deepEqual(results.map(team => [team.name, team.members.length]), [['Solo', 1], ['Squad', 3]]);
    assert.equal(results[0].members[0].id, 'p1');
    delete players.p1;
    Teams.assign(players, 'solo', 'p0', true);
    assert.equal(players.p0.team, 'sky');
    assert.equal(players.p2.team, 'sun');
    assert.equal(players.p3.team, 'sun');
    const single = roster(0);
    Teams.assign(single, 'solo', 'p0');
    assert.equal(Teams.standings(Object.values(single), 'solo').length, 1);
});

test('team rankings aggregate individual scores, freeze totals and award shared first place', () => {
    const players = roster(0, 1, 2, 3);
    Teams.assign(players, 'duos');
    const scores = () => Teams.standings(Object.values(players), 'duos');
    players.p0.score = 4;
    players.p1.score = 3;
    players.p3.score = 2;
    const finish = scores();
    assert.deepEqual(finish.map(t => [t.id, t.score, t.rank]), [['sun', 5, 1], ['sky', 4, 2]]);
    players.p2.score = 1;
    assert.deepEqual(scores().map(t => [t.score, t.rank]), [[5, 1], [5, 1]]);
    players.p0.score--;
    players.p2.score++;
    assert.equal(scores()[0].score, 5);
    assert.equal(finish[1].score, 4);
    assert.equal(finish[1].members[0].score, 4);
});

test('weapons pass through teammates but can hit those same players in free for all', () => {
    const players = roster(0, 1, 2);
    const fire = () => {
        Powerups.collect(players.p0, 'freeze', 1);
        return Powerups.fire(players.p0, 1, players, Array(27 * 15).fill(0), 10);
    };
    Teams.assign(players, 'solo', 'p2');
    assert.equal(fire().freeze.id, 'p2');
    Teams.assign(players, 'ffa');
    assert.equal(fire().freeze.id, 'p1');
});

test('only the host can set a lobby mode, and steals count once for the winning team', () => {
    const match = new Match();
    match.join('host');
    match.join('rival');
    match.changeBot('host', 2);
    assert.equal(match.mode, 'ffa');
    assert.equal(match.setMode('rival', 'duos'), false);
    assert.equal(match.setMode('host', 'invalid'), false);
    assert.equal(match.setMode('host', 'duos'), true);
    const bot = Object.values(match.players).find(p => p.bot);
    assert.equal(bot.team, match.players.host.team);
    match.start('host', 0);
    assert.equal(match.setMode('host', 'solo'), false);
    match.advance(3000);
    const tile = { index: 0, round: 1 };
    match.paint('rival', tile, 3100);
    match.paint('host', tile, 3200);
    match.paint('host', { ...tile, bot: bot.id }, 3300);
    match.paint('host', { ...tile, index: 1 }, 3400);
    match.advance(match.deadline);
    match.leave('host');
    const final = Teams.standings(match.results, match.mode);
    assert.deepEqual(final.map(t => [t.id, t.score]), [['sky', 2], ['sun', 0]]);
    assert.equal(final[0].members.length, 2);
    match.start('rival', 70000);
    const rematch = Teams.standings(Object.values(match.players), match.mode);
    assert.deepEqual(rematch.map(t => t.score), [0, 0]);
});
