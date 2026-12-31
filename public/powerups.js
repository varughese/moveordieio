// The server awards pickups and resolves shots. The browser shares the
// movement multipliers, bot targeting rules and event format.
const Powerups = (() => {
    const ice = typeof module === 'undefined' ? FreezeGun : require('./freeze');
    const items = {
        freeze: {
            name: 'Freeze gun', color: '#6ceeff', weapon: true, duration: ice.duration,
            description: 'Freeze the first rival in your line of fire for 2 seconds.'
        },
        goo: {
            name: 'Goo gun', color: '#aaff43', weapon: true, duration: 3000,
            description: 'Halve a rival’s running speed for 3 seconds.'
        },
        burst: {
            name: 'Paint bomb', color: '#ff80bd', weapon: true, duration: 0,
            description: 'Burst in all directions to claim up to 8 nearby tiles.'
        },
        speed: {
            name: 'Turbo boots', color: '#ffb637', weapon: false, duration: 6000,
            description: 'Run 40% faster for 6 seconds and shake off goo.'
        },
        shield: {
            name: 'Shield', color: '#c39aff', weapon: false, duration: 7000,
            description: 'Block freeze and goo shots for 7 seconds and shake off goo.'
        }
    };
    const kinds = Object.keys(items);
    const burstRadius = 210;

    function roll(previous) {
        const choices = kinds.filter(kind => kind !== previous);
        return choices[Math.floor(Math.random() * choices.length)];
    }

    function reset(p) {
        Object.assign(p, { armed: false, weapon: null, frozenUntil: 0, slowUntil: 0, speedUntil: 0, shieldUntil: 0 });
    }

    function collect(p, kind, now) {
        if (!p || p.frozenUntil > now || !kinds.includes(kind)) return;
        const item = items[kind];
        if (item.weapon && p.armed) return;
        // Passive pickups can be collected while carrying a weapon.
        const gear = item.weapon ? { armed: true, weapon: kind } :
            { [kind + 'Until']: now + item.duration, slowUntil: 0 };
        Object.assign(p, gear);
        return gear;
    }

    function speed(p, now) {
        if (p.slowUntil > now) return .5;
        return p.speedUntil > now ? 1.4 : 1;
    }

    function allies(a, b) {
        return a.team != null && a.team === b.team;
    }

    // Only target faces adjacent to arena air. The bricks behind the walls
    // and under the floor cannot be taken back by a player running past.
    function burstTiles(p, ground) {
        const tiles = [];
        for (let i = 0; i < ground.length; i++) {
            if (ground[i] !== 1) continue;
            const x = i % 27;
            const y = Math.floor(i / 27);
            if (x < 1 || x > 25 || y > 13) continue;
            const exposed = (x > 2 && !ground[i - 1]) || (x < 24 && !ground[i + 1]) ||
                (x >= 2 && x <= 24 && ((y > 1 && !ground[i - 27]) || (y < 12 && !ground[i + 27])));
            if (!exposed) continue;
            const distance = Math.hypot(x * 62 + 31 - (p.x + 24), y * 62 + 31 - (p.y + 30));
            if (distance <= burstRadius) tiles.push({ i, distance });
        }
        return tiles.sort((a, b) => a.distance - b.distance).map(tile => tile.i);
    }

    function fire(p, direction, players, ground, now, paintIndex) {
        if (!p?.armed || p.frozenUntil > now || ![-1, 1].includes(direction)) return;
        const kind = p.weapon || 'freeze';
        if (!items[kind]?.weapon) return;
        p.armed = false;
        p.weapon = null;
        if (kind === 'burst') {
            const paints = [];
            // Use the match's normal ownership and team rules for every tile.
            for (const index of burstTiles(p, ground)) {
                const change = paintIndex(index);
                if (change) paints.push(change);
                if (paints.length === 8) break;
            }
            const x = p.x + 24;
            return { shooter: p.id, kind, beam: { x, y: p.y + 30, endX: x }, paints };
        }

        const rivals = Object.values(players).filter(target => !allies(p, target));
        const beam = ice.trace(p, direction, rivals, (x, y) => ground[y * 27 + x] === 1);
        const shot = { shooter: p.id, kind, beam };
        const hit = players[beam.hit];
        if (!hit) return shot;
        if (hit.shieldUntil > now) {
            shot.blocked = hit.id;
        } else if (kind === 'goo') {
            hit.slowUntil = now + items.goo.duration;
            shot.slow = { id: hit.id, slowUntil: hit.slowUntil };
        } else if (!(hit.frozenUntil > now)) {
            hit.frozenUntil = now + items.freeze.duration;
            shot.freeze = { id: hit.id, x: hit.x, y: hit.y, frozenUntil: hit.frozenUntil };
        }
        return shot;
    }

    // Tile captures still flow through the regular client paint handler.
    function apply(players, event) {
        if (event.collected && players[event.collected]) Object.assign(players[event.collected], event.gear);
        if (event.shooter && players[event.shooter]) {
            players[event.shooter].armed = false;
            players[event.shooter].weapon = null;
        }
        const target = event.freeze || event.slow;
        if (target && players[target.id]) Object.assign(players[target.id], target);
    }

    return { items, kinds, roll, reset, collect, fire, speed, apply, allies, burstTiles, burstRadius };
})();

if (typeof module !== 'undefined') module.exports = Powerups;
