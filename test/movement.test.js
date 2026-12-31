const test = require('node:test');
const assert = require('node:assert/strict');
const { MovementSender, RemoteMovement } = require('../public/movement');

test('sends periodic positions, turns and the final stop without idle traffic', () => {
    const sender = new MovementSender();
    const body = { x: 20, y: 40, velocity: { x: 200, y: 0 } };
    assert.equal(sender.sample(body, 1, 0).x, 20);
    body.x = 25;
    assert.equal(sender.sample(body, 1, 25), null);
    body.x = 30;
    assert.equal(sender.sample(body, 1, 50).x, 30);
    body.x = 32;
    assert.equal(sender.sample(body, 0, 60).direction, 0);
    body.x = 33;
    assert.equal(sender.sample(body, 0, 70), null);
    assert.deepEqual(sender.sample(body, 0, 80), { t: 80, x: 33, y: 40, vx: 0, vy: 0, direction: 0 });
    assert.equal(sender.sample(body, 0, 2000), null);
});

test('interpolates across different clock origins and caps extrapolation during stalls', () => {
    const remote = new RemoteMovement();
    const sprite = {};
    remote.push({ t: 5000, x: 50, y: 0, vx: 200, vy: 0, direction: 1 }, 100);
    remote.push({ t: 5050, x: 60, y: 10, vx: 200, vy: 0, direction: 1 }, 150);
    assert.equal(remote.apply(sprite, 175), 1);
    assert.deepEqual(sprite, { x: 55, y: 5 });
    remote.apply(sprite, 225);
    assert.equal(sprite.x, 65);
    remote.apply(sprite, 1000);
    assert.equal(sprite.x, 70);
});

test('uneven delivery and stale packets cannot change the final stopping point', () => {
    const remote = new RemoteMovement();
    const sprite = {};
    const arrivals = [130, 131, 190, 260, 285, 365];
    arrivals.forEach((arrival, i) => {
        const vx = i === arrivals.length - 1 ? 0 : 200;
        remote.push({ t: i * 50, x: i * 10, y: 262, vx, vy: 0, direction: vx ? 1 : 0 }, arrival);
        remote.apply(sprite, arrival);
    });
    remote.push({ t: 200, x: 40, y: 262, vx: 200, vy: 0, direction: 1 }, 400);
    assert.equal(remote.apply(sprite, 500), 0);
    assert.deepEqual(sprite, { x: 50, y: 262 });
});
