const test = require('node:test');
const assert = require('node:assert/strict');
const setup = require('../test-support/worker');

test('the games index links to each game by title', { timeout: 20000 }, async t => {
    const { fetch } = await setup(t);
    const index = await (await fetch('/coolmatgames')).text();
    assert.match(index, /<h1>coolmatgames<\/h1>/);
    assert.ok(index.includes('<a href="/tiles/">Tile Rush</a>'));
    assert.ok(index.includes('<a href="https://crate-rush.matvarughese3.workers.dev/">Crate Rush</a>'));
});

test('the /tiles/ game is self-contained and shares lobbies', { timeout: 20000 }, async t => {
    const { connect, fetch } = await setup(t);
    const redirect = await fetch('/tiles?room=ABC234&debug=1', { redirect: 'manual' });
    assert.equal(redirect.status, 307);
    assert.ok(redirect.headers.get('location').endsWith('/tiles/?room=ABC234&debug=1'));
    assert.match(await (await fetch('/tiles/')).text(), /<title>Tile Rush/);
    for (const asset of ['transport.js', 'game.css', 'assets/maps/map_01.json']) {
        const nested = await fetch('/tiles/' + asset);
        assert.equal(nested.status, 200);
        assert.equal(await nested.text(), await (await fetch('/' + asset)).text());
    }
    assert.equal((await fetch('/tiles/ws')).status, 426);
    const host = await connect(undefined, undefined, undefined, '/tiles/ws').next('welcome');
    const friend = await connect(host.code).next('room');
    assert.equal(friend.host, host.id);
    assert.equal(Object.keys(friend.players).length, 2);
});
