// Send positions at 20 Hz while moving, plus starts, turns and stops.
var SNAPSHOT_MS = 50;

function MovementSender() {
    this.next = 0;
}

MovementSender.prototype.sample = function (body, direction, now) {
    var moving = body.x !== this.x || body.y !== this.y;
    var changed = moving !== this.moving || direction !== this.direction;
    this.x = body.x;
    this.y = body.y;
    this.moving = moving;
    this.direction = direction;

    if (!changed && (!moving || now < this.next)) return null;

    // Keep the cadence independent of how the interval rounds to frames.
    if (changed || now - this.next >= SNAPSHOT_MS) this.next = now;
    this.next += SNAPSHOT_MS;
    return {
        t: now,
        x: body.x,
        y: body.y,
        vx: moving ? body.velocity.x : 0,
        vy: moving ? body.velocity.y : 0,
        direction: direction
    };
};

function RemoteMovement() {
    this.samples = [];
    this.offset = Infinity;
}

RemoteMovement.prototype.push = function (state, receivedAt) {
    var samples = this.samples;
    if (samples.length && state.t <= samples[samples.length - 1].t) return;

    // Each browser's clock has a different origin. Track the fastest delivery,
    // allowing the estimate to rise slowly if the route gets slower.
    this.offset = Math.min(this.offset + 1, receivedAt - state.t);
    samples.push(state);
    if (samples.length > 10) samples.shift();
};

RemoteMovement.prototype.apply = function (sprite, now) {
    var samples = this.samples;
    if (!samples.length) return;

    // Play one snapshot behind to absorb uneven packet arrivals.
    var t = now - this.offset - SNAPSHOT_MS;
    while (samples.length > 1 && samples[1].t <= t) samples.shift();

    var a = samples[0];
    var b = samples[1];
    if (b) {
        var fraction = Math.max(0, (t - a.t) / (b.t - a.t));
        sprite.x = a.x + (b.x - a.x) * fraction;
        sprite.y = a.y + (b.y - a.y) * fraction;
    } else {
        // Bridge a late packet, but never keep moving through a network stall.
        var seconds = Math.max(0, Math.min(t - a.t, SNAPSHOT_MS)) / 1000;
        sprite.x = a.x + a.vx * seconds;
        sprite.y = a.y + a.vy * seconds;
    }
    return a.direction;
};

if (typeof module !== 'undefined') {
    module.exports = { MovementSender: MovementSender, RemoteMovement: RemoteMovement };
}
