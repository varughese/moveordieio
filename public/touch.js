// Capture each thumb independently so a long drag can cross the middle of the
// screen while the other hand jumps or fires.
function createTouchControls(arena, fire) {
    const zone = arena.querySelector('#move-zone');
    const stick = arena.querySelector('#stick');
    const thumb = arena.querySelector('#thumb');
    const jump = arena.querySelector('#jump');
    const trigger = arena.querySelector('#fire');
    const held = new Set();
    let origin, jumping, jumpSampled, tapUntil = 0;

    if (window.matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0) {
        arena.dataset.touch = '';
    } else {
        window.addEventListener('pointerdown', function discover(event) {
            if (event.pointerType !== 'touch') return;
            arena.dataset.touch = '';
            window.removeEventListener('pointerdown', discover, true);
        }, true);
    }

    zone.addEventListener('pointerdown', event => {
        if (event.button !== 0 || origin) return;
        event.preventDefault();
        zone.setPointerCapture(event.pointerId);
        const { left, top } = zone.getBoundingClientRect();
        origin = {
            id: event.pointerId, left, top,
            x: event.clientX - left, y: event.clientY - top,
            radius: stick.offsetWidth * .3
        };
        stick.classList.add('active');
        steer(event);
    });

    function steer(event) {
        if (event.pointerId !== origin?.id) return;
        let dx = event.clientX - origin.left - origin.x;
        let dy = event.clientY - origin.top - origin.y;
        const distance = Math.hypot(dx, dy);
        // The base follows a long swipe. Reversing only takes one stick's
        // travel, even after dragging across the whole screen.
        if (distance > origin.radius) {
            const scale = origin.radius / distance;
            origin.x += dx * (1 - scale);
            origin.y += dy * (1 - scale);
            dx *= scale;
            dy *= scale;
        }
        stick.style.transform = 'translate(' + origin.x + 'px,' + origin.y + 'px) translate(-50%, -50%)';
        thumb.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
        held.clear();
        if (Math.abs(dx) >= 8) held.add(dx < 0 ? 'left' : 'right');
        if (dy >= 18 && dy >= Math.abs(dx) * .8) held.add('down');
    }
    zone.addEventListener('pointermove', steer);

    function stopMoving() {
        origin = null;
        held.clear();
        stick.classList.remove('active');
        stick.style.transform = thumb.style.transform = '';
    }

    jump.addEventListener('pointerdown', event => {
        if (event.button !== 0 || jumping != null) return;
        event.preventDefault();
        jumping = event.pointerId;
        jump.setPointerCapture(jumping);
        tapUntil = 0;
        jumpSampled = false;
        jump.classList.add('held');
    });

    function release(event) {
        if (event.pointerId === origin?.id) stopMoving();
        if (event.pointerId !== jumping) return;
        // Keep a tap that began and ended between physics frames for one step.
        if (event.type === 'pointerup' && !jumpSampled) tapUntil = performance.now() + 80;
        jumping = null;
        jump.classList.remove('held');
    }

    function reset() {
        stopMoving();
        jumping = null;
        jump.classList.remove('held');
        tapUntil = 0;
    }

    // Safari can omit click for secondary touches. Fire once on contact and
    // still support keyboard and assistive activation via click.
    trigger.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        fire();
    });
    trigger.addEventListener('click', event => {
        if (event.detail === 0) fire();
    });
    jump.addEventListener('click', event => {
        if (event.detail === 0) tapUntil = performance.now() + 80;
    });

    for (const type of ['contextmenu', 'selectstart']) {
        arena.addEventListener(type, event => {
            if (arena.dataset.touch === undefined || !['playing', 'tutorial'].includes(arena.dataset.phase)) return;
            if (!event.target.closest('input, textarea, #chat-panel, dialog')) event.preventDefault();
        });
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        window.addEventListener(type, release, true);
    }
    for (const event of ['blur', 'pagehide', 'orientationchange']) window.addEventListener(event, reset);
    document.addEventListener('visibilitychange', reset);
    document.addEventListener('focusin', event => {
        if (event.target.matches('input, textarea, dialog *')) reset();
    });

    function read(key) {
        if (key !== 'up') return held.has(key);
        if (jumping != null) {
            jumpSampled = true;
            return true;
        }
        const tapped = tapUntil > performance.now();
        tapUntil = 0;
        return tapped;
    }
    return { read, reset, get enabled() { return arena.dataset.touch !== undefined; } };
}

if (typeof module !== 'undefined') module.exports = createTouchControls;
