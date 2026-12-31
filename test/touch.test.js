const test = require('node:test');
const assert = require('node:assert/strict');
const createTouchControls = require('../public/touch');

function game(t, coarse = true) {
    global.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: coarse }) });
    global.document = new EventTarget();
    t.after(() => {
        delete global.window;
        delete global.document;
    });
    function element() {
        const classes = new Set();
        return Object.assign(new EventTarget(), {
            style: {}, classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
            setPointerCapture(id) { this.captured = id; }
        });
    }
    const zone = element(), stick = element(), thumb = element(), jump = element(), fire = element();
    const elements = { '#move-zone': zone, '#stick': stick, '#thumb': thumb, '#jump': jump, '#fire': fire };
    stick.offsetWidth = 100;
    zone.getBoundingClientRect = () => ({ left: 20, top: 5 });
    const arena = Object.assign(element(), {
        dataset: { phase: 'playing' }, querySelector: selector => elements[selector], closest: () => null
    });
    let shots = 0;
    const controls = createTouchControls(arena, () => shots++);
    const keys = () => ['left', 'right', 'down', 'up'].filter(controls.read);
    return { arena, zone, stick, thumb, jump, fire, controls, keys, shots: () => shots };
}

function dispatch(target, type, pointerId = 1, clientX = 120, clientY = 95, detail = 1) {
    return target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
        pointerId, clientX, clientY, pointerType: 'touch', button: 0, detail
    }));
}

test('the joystick spawns at a new origin on each contact and ignores thumb jitter', t => {
    const { zone, stick, keys } = game(t);
    dispatch(zone, 'pointerdown');
    assert.equal(zone.captured, 1);
    assert.match(stick.style.transform, /100px,90px/);
    dispatch(zone, 'pointermove', 1, 126, 104);
    assert.deepEqual(keys(), []);
    dispatch(zone, 'pointermove', 1, 147, 95);
    assert.deepEqual(keys(), ['right']);
    dispatch(zone, 'pointermove', 1, 120, 122);
    assert.deepEqual(keys(), ['down']);
    dispatch(window, 'pointerup');
    assert.deepEqual(keys(), []);
    assert.equal(stick.style.transform, '');
    dispatch(zone, 'pointerdown', 2, 50, 300);
    assert.match(stick.style.transform, /30px,295px/);
    assert.deepEqual(keys(), []);
});

test('a long drag follows the finger and can reverse without returning to the initial touch', t => {
    const { zone, thumb, keys } = game(t);
    dispatch(zone, 'pointerdown');
    dispatch(zone, 'pointermove', 1, 350);
    assert.match(thumb.style.transform, /30px,0px/);
    assert.deepEqual(keys(), ['right']);
    dispatch(zone, 'pointerdown', 3);
    dispatch(zone, 'pointermove', 3, 90);
    dispatch(window, 'pointerup', 3);
    assert.deepEqual(keys(), ['right']);
    dispatch(zone, 'pointermove', 1, 310);
    assert.deepEqual(keys(), ['left']);
    dispatch(window, 'lostpointercapture');
    assert.deepEqual(keys(), []);
});

test('steer, hold jump and shoot once with independent fingers', t => {
    const { zone, jump, fire, keys, shots } = game(t);
    dispatch(zone, 'pointerdown');
    dispatch(zone, 'pointermove', 1, 138);
    dispatch(jump, 'pointerdown', 2);
    assert.equal(jump.captured, 2);
    assert.deepEqual(keys(), ['right', 'up']);
    dispatch(zone, 'pointermove', 1, 103);
    dispatch(fire, 'pointerdown', 3);
    dispatch(fire, 'click', 3);
    dispatch(window, 'pointerup', 3);
    assert.equal(shots(), 1);
    assert.deepEqual(keys(), ['left', 'up']);
    dispatch(window, 'pointerup', 2);
    assert.deepEqual(keys(), ['left']);
    dispatch(fire, 'click', 3, 0, 0, 0);
    assert.equal(shots(), 2);
});

test('quick jumps between frames register once, cancelled gestures never register', t => {
    const { jump, keys } = game(t);
    dispatch(jump, 'pointerdown');
    dispatch(window, 'pointerup');
    assert.deepEqual(keys(), ['up']);
    assert.deepEqual(keys(), []);
    dispatch(jump, 'pointerdown');
    dispatch(window, 'pointercancel');
    assert.deepEqual(keys(), []);
});

test('touch discovery and input cleanup survive interruptions and phase changes', t => {
    const { zone, jump, keys, controls } = game(t, false);
    assert.equal(controls.enabled, false);
    dispatch(window, 'pointerdown');
    assert.equal(controls.enabled, true);
    for (const reset of [
        () => dispatch(window, 'blur'),
        () => dispatch(window, 'orientationchange'),
        () => dispatch(window, 'pagehide'),
        () => dispatch(document, 'visibilitychange'),
        controls.reset
    ]) {
        dispatch(zone, 'pointerdown');
        dispatch(zone, 'pointermove', 1, 146);
        dispatch(jump, 'pointerdown', 2);
        dispatch(window, 'pointerup', 2);
        reset();
        assert.deepEqual(keys(), []);
    }
});

test('long presses cannot select the game or open a callout, but text fields and chat stay usable', t => {
    const { arena } = game(t);
    for (const type of ['contextmenu', 'selectstart']) {
        arena.closest = () => null;
        arena.dataset.phase = 'playing';
        assert.equal(dispatch(arena, type), false);
        arena.dataset.phase = 'tutorial';
        assert.equal(dispatch(arena, type), false);
        arena.closest = () => ({ id: 'chat-panel' });
        assert.equal(dispatch(arena, type), true);
        arena.closest = () => null;
        arena.dataset.phase = 'lobby';
        assert.equal(dispatch(arena, type), true);
    }
});
