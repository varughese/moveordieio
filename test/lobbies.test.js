const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const connect = require('socket.io-client');
const server = require('../api/game');

test('join by code, lobby chat, seat transfers and reconnects stay isolated', { timeout: 8000 }, async t => {
    const clients = [];
    t.after(() => {
        clients.forEach(s => s.disconnect());
        server.close();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    function join(code) {
        const client = connect('http://127.0.0.1:' + server.address().port, {
            query: code ? { room: code } : {},
            forceNew: true, reconnection: false, transports: ['websocket']
        });
        clients.push(client);
        return client;
    }
    const a = join();
    const [first] = await once(a, 'room');
    const b = join(first.code);
    const c = join();
    const [[room], [other]] = await Promise.all([once(b, 'room'), once(c, 'room')]);
    assert.equal(room.code, first.code);
    assert.notEqual(room.code, other.code);
    await once(join('000000'), 'lobby_missing');
    const missing = once(a, 'lobby_missing');
    a.emit('join_lobby', 'bogus');
    await missing;
    const received = [];
    b.on('chat', msg => received.push(msg));
    a.emit('chat', { text: 'spoof', id: c.id });
    a.emit('chat', '    ');
    a.emit('chat', 'x'.repeat(201));
    const reply = once(b, 'chat');
    a.emit('chat', '  Hello <b>there</b>  ');
    const [message] = await reply;
    assert.deepEqual(message, { id: a.id, name: 'Player 1', color: 'blue', text: 'Hello <b>there</b>' });

    const sent = once(c, 'chat');
    c.emit('chat', 'Other lobby');
    const [previous] = await sent;
    const change = Promise.all([once(a, 'room'), once(a, 'chat_history'), once(b, 'room')]);
    a.emit('join_lobby', other.code.toLowerCase());
    const [[joined], [history], [left]] = await change;
    assert.equal(joined.code, other.code);
    assert.equal(joined.players[a.id].slot, 1);
    assert.equal(left.host, b.id);
    assert.deepEqual(Object.keys(left.players), [b.id]);
    assert.deepEqual(history, [previous]);

    const limited = once(a, 'chat_limited');
    for (let i = 0; i < 6; i++) a.emit('chat', 'test ' + i);
    await limited;
    const added = once(a, 'room');
    const late = join(other.code);
    const [[log]] = await Promise.all([once(late, 'chat_history'), added]);
    assert.equal(log.length, 5);
    assert.deepEqual(received, [message]);
    const departed = once(a, 'room');
    c.disconnect();
    assert.equal((await departed)[0].host, a.id);
    const closed = once(b, 'disconnect');
    b.disconnect();
    await closed;
    // Flush the disconnect on the server before reconnecting to the old code.
    await new Promise(resolve => a.emit('latency_check', resolve));
    const fresh = join(first.code);
    const [[again], [empty]] = await Promise.all([once(fresh, 'room'), once(fresh, 'chat_history')]);
    assert.equal(again.host, fresh.id);
    assert.equal(again.code, first.code);
    assert.deepEqual(empty, []);
});
