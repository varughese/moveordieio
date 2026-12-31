const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const setup = require('../test-support/worker');

test('join by code, lobby chat, seat transfers and reconnects stay isolated', { timeout: 20000 }, async t => {
    const { connect } = await setup(t);
    const a = connect();
    const [host, first] = await Promise.all([a.next('welcome'), a.next('room')]);
    const b = connect(first.code);
    const c = connect();
    const [guest, room, other] = await Promise.all([b.next('welcome'), b.next('room'), c.next('room')]);
    assert.equal(room.code, first.code);
    assert.notEqual(room.code, other.code);
    await connect('000000').next('lobby_missing');
    await connect('bogus').next('lobby_missing');
    const received = [];
    b.messages.on('chat', msg => received.push(msg));
    a.send('chat', { text: 'spoof', id: other.host });
    a.send('chat', '    ');
    a.send('chat', 'x'.repeat(201));
    a.send('chat', '  Hello <b>there</b>  ');
    const message = await b.next('chat');
    assert.deepEqual(message, { id: host.id, name: 'Player 1', color: 'blue', text: 'Hello <b>there</b>' });

    c.send('chat', 'Other lobby');
    const previous = await c.next('chat');
    // The browser reserves a new seat before explicitly leaving the old lobby.
    const next = connect(other.code.toLowerCase());
    const [seat, joined, history] = await Promise.all([next.next('welcome'), next.next('room'), next.next('chat_history')]);
    assert.equal(joined.code, other.code);
    assert.equal(joined.players[seat.id].slot, 1);
    assert.deepEqual(history, [previous]);
    a.send('leave');
    const left = await b.next('room');
    assert.equal(left.host, guest.id);
    assert.deepEqual(Object.keys(left.players), [guest.id]);

    const limited = next.next('chat_limited');
    for (let i = 0; i < 6; i++) next.send('chat', 'test ' + i);
    await limited;
    const added = next.next('room');
    const late = connect(other.code);
    const [log] = await Promise.all([late.next('chat_history'), added]);
    assert.equal(log.length, 6);
    assert.equal(log.at(-1).text, 'test 4');
    assert.deepEqual(received, [message]);
    c.send('leave');
    assert.equal((await next.next('room')).host, seat.id);
    const closed = once(b.socket, 'close');
    b.send('leave');
    await closed;
    const fresh = connect(first.code);
    const [newSeat, again, empty] = await Promise.all([fresh.next('welcome'), fresh.next('room'), fresh.next('chat_history')]);
    assert.equal(again.host, newSeat.id);
    assert.equal(again.code, first.code);
    assert.deepEqual(empty, []);
});
