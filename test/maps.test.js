const test = require('node:test');
const assert = require('node:assert/strict');
const Arenas = require('../public/maps');
const classic = require('../public/assets/maps/map_01.json');

test('map ids are unique and Classic keeps the original Tiled layout', () => {
    assert.equal(new Set(Arenas.list.map(a => a.id)).size, Arenas.list.length);
    assert.equal(Arenas.get('missing').id, 'classic');
    assert.deepEqual(Arenas.ground('classic'), classic.layers.find(l => l.name === 'ground').data);
});

test('round snapshots replace stale geometry, collision flags and paint on a reused layer', () => {
    const data = Arenas.get('classic').rows.map(row => Array.from(row, () => ({
        setCollision(...sides) { this.solid = sides.length === 4 && sides.every(Boolean); },
        resetCollision() { this.solid = false; }
    })));
    let rebuilt = 0;
    const layer = {
        index: 0, layer: { data },
        map: { calculateFaces(index) { assert.equal(index, 0); rebuilt++; } }
    };
    const tileIndex = color => color === 'blue' ? 2 : 1;
    const tiles = data.flat();
    for (const id of ['classic', 'orbit', 'orbit', 'crown', 'switchback', 'chimes', 'classic']) {
        // A missing platform and a phantom block must heal even on a rematch.
        data[0][0].index = -1;
        data[0][0].solid = false;
        data[1][2].index = 2;
        data[1][2].solid = true;
        layer.dirty = false;
        const before = rebuilt;
        const paint = { 1: 'blue', 29: 'blue' };
        assert.equal(Arenas.applyLayout(layer, id, paint, tileIndex), id);
        const ground = Arenas.ground(id);
        assert.deepEqual(tiles.map(t => t.solid), ground.map(Boolean));
        assert.deepEqual(tiles.map(t => t.index), ground.map((on, i) => on ? tileIndex(paint[i]) : -1));
        assert.equal(rebuilt, before + 1);
        assert.equal(layer.dirty, true);
    }
});

for (const arena of Arenas.list) {
    test(arena.name + ' has four clear spawns and enclosed playable bounds', () => {
        const { rows, spawns } = arena;
        assert.equal(rows.length, 15);
        for (const row of rows) assert.match(row, /^[.#]{27}$/);
        // Row 14 is decoration below the arena floor.
        for (const row of rows.slice(0, 14)) assert.equal(row[1] + row[25], '##');
        for (const y of [0, 13]) assert.equal(rows[y].slice(1, 26), '#'.repeat(25));
        assert.equal(spawns.length, 4);
        for (const { x, y } of spawns) {
            for (const dx of [0, 47]) for (const dy of [0, 59]) {
                assert.equal(rows[Math.floor((y + dy) / 62)][Math.floor((x + dx) / 62)], '.');
            }
            assert.equal(spawns.filter(p => Math.abs(p.x - x) < 48 && Math.abs(p.y - y) < 60).length, 1);
        }
    });

    // Check the geometry used for bot and pickup targets. A jump can lift a
    // runner three rows, but only from a column with room to clear the ledge.
    test(arena.name + ' provides stepping stones to every platform', () => {
        const rows = arena.rows;
        const surfaces = [];
        for (let y = 1; y <= 13; y++) {
            for (let x = 2; x <= 24; x++) {
                if (rows[y][x] === '#' && rows[y - 1][x] === '.') surfaces.push({ x, y });
            }
        }
        const reachable = new Set(surfaces.filter(p => p.y === 13));
        for (const from of reachable) {
            for (const to of surfaces) {
                if (reachable.has(to) || from.y - to.y > 3 || to.y > from.y) continue;
                if (Math.abs(from.x - to.x) > 5) continue;
                if (rows.slice(to.y - 1, from.y).some(r => r[from.x] === '#')) continue;
                const left = Math.min(from.x, to.x);
                const right = Math.max(from.x, to.x);
                if (!rows[to.y - 1].slice(left, right + 1).includes('#')) reachable.add(to);
            }
        }
        assert.deepEqual(surfaces.filter(p => !reachable.has(p)), []);
    });
}
