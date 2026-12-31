const test = require('node:test');
const assert = require('node:assert/strict');
const TrafficLog = require('../public/inspector');

test('physics rate counts both updates at 30 FPS and network peaks expire after 15 seconds', () => {
    const timing = new TrafficLog.Timing(100);
    for (let i = 0; i < 30; i++) timing.steps += 2;
    timing.probes.push({ at: 250, rtt: 80 }, { at: 1000, rtt: 20 });
    assert.deepEqual(timing.sample(1100), { stepsPerSecond: 60, peakRttMs: 80 });
    assert.equal(timing.sample(15250).peakRttMs, 20);
    assert.equal(timing.sample(16000).peakRttMs, null);
});

test('traffic measures JSON bytes and excludes inspector probes in both directions', () => {
    const log = new TrafficLog();
    const paint = { index: 51, color: 'blue', score: 2 };
    log.record('out', 'paint', 51, 120);
    log.record('in', 'paint', paint, 165);
    log.record('out', 'debug_snapshot', 180, 180);
    log.record('in', 'debug_snapshot', { score: 2 }, 190);
    assert.deepEqual(log.history(250).at(-1), {
        in: 1, out: 1, inBytes: Buffer.byteLength(JSON.stringify(paint)), outBytes: 2
    });
    assert.equal(log.filter('all', 'game').length, 2);
    assert.equal(log.filter('in', 'debug_snapshot').length, 1);
    assert.equal(log.filter('out', 'paint')[0].data, 51);
    assert.deepEqual(log.history(15250), Array.from({ length: 60 }, () => ({})));
});

test('the inspector keeps the newest 300 events and a bounded 15-second graph', () => {
    const log = new TrafficLog();
    for (let i = 0; i < 320; i++) log.record('out', 'update_moves', { t: i }, i * 250);
    log.record('in', 'room', { phase: 'lobby' }, 80000);
    const events = log.filter('all', 'all');
    assert.equal(events.length, 300);
    assert.equal(events.at(-1).data.t, 21);
    assert.deepEqual(log.filter('in', 'room'), [events[0]]);
    assert.equal(log.history(80250).length, 60);
    assert.equal(log.history(80250).at(-1).in, 1);
    assert.ok(log.buckets.size <= 61);
});
