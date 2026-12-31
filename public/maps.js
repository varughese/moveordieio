// Each row is one strip of 62px tiles in the 27 × 15 world. These layouts
// drive the server, Phaser collision layer, bot targets and lobby previews.
const Arenas = (() => {
    // Center a 48 × 60 runner on its launch tile, one pixel above the floor.
    const spawn = (column, floor) => ({ x: column * 62 + 7, y: floor * 62 - 61 });
    const list = [
        {
            id: 'classic', name: 'Classic', accent: '#a6adff',
            rows: [
                '###########################',
                '##.......................##',
                '.#.......................#.',
                '##.......#########.......##',
                '##.......................##',
                '.#..###.............###..#.',
                '##.....###.......###.....##',
                '###.....................###',
                '##.......................##',
                '.#...........#...........#.',
                '##..####....#.#....####..##',
                '##.........#...#.........##',
                '##.......................##',
                '.#########################.',
                '..#######################..'
            ],
            spawns: [{ x: 260, y: 100 }, { x: 1320, y: 100 }, { x: 1100, y: 650 }, { x: 525, y: 650 }]
        },
        {
            id: 'crown', name: 'Crown Peaks', accent: '#fdaa52',
            rows: [
                '###########################',
                '##.......................##',
                '##.......................##',
                '#####.......###.......#####',
                '##.......................##',
                '##....###.........###....##',
                '##........#.....#........##',
                '##.##.......###.......##.##',
                '##.......................##',
                '##.....###.......###.....##',
                '######.....#####.....######',
                '##.......................##',
                '##.......................##',
                '###########################',
                '###########################'
            ],
            spawns: [spawn(4, 3), spawn(22, 3), spawn(18, 9), spawn(8, 9)]
        },
        {
            id: 'switchback', name: 'Switchback', accent: '#5ee5ff',
            rows: [
                '###########################',
                '##.......................##',
                '##.......................##',
                '##....#############......##',
                '##.......................##',
                '#####...............#######',
                '##.......................##',
                '##....###########........##',
                '##.......................##',
                '########.........####....##',
                '##........#####.......#####',
                '##.......................##',
                '##.......................##',
                '###########################',
                '###########################'
            ],
            spawns: [spawn(4, 5), spawn(22, 5), spawn(19, 9), spawn(4, 9)]
        },
        {
            id: 'orbit', name: 'Orbit', accent: '#e391ff',
            rows: [
                '###########################',
                '##.......................##',
                '##.......................##',
                '##........#######........##',
                '##...###...........###...##',
                '##.......................##',
                '##.##.................##.##',
                '##..........###..........##',
                '##....###.........###....##',
                '##.......................##',
                '##.##.....#######.....##.##',
                '##.......................##',
                '##.......................##',
                '###########################',
                '###########################'
            ],
            spawns: [spawn(6, 4), spawn(20, 4), spawn(23, 10), spawn(3, 10)]
        },
        {
            id: 'chimes', name: 'Wind Chimes', accent: '#72fdb4',
            rows: [
                '###########################',
                '##.......................##',
                '##.......................##',
                '##...##.............##...##',
                '##..........###..........##',
                '####....##.......##....####',
                '##.......................##',
                '##...##....#...#....##...##',
                '##.........#...#.........##',
                '##.#....#.........#....#.##',
                '##.#.##.#...###...#.##.#.##',
                '##.......................##',
                '##.......................##',
                '###########################',
                '###########################'
            ],
            spawns: [spawn(6, 3), spawn(20, 3), spawn(21, 10), spawn(5, 10)]
        }
    ];

    function get(id) {
        return list.find(arena => arena.id === id) || list[0];
    }

    function ground(id) {
        return Array.from(get(id).rows.join(''), cell => cell === '#' ? 1 : 0);
    }

    // Restore the entire board from a room snapshot. The lobby, tutorial and
    // matches share one layer, so neither its old indices nor a cached map ID
    // can tell us which cells should be solid at the start of a round.
    function applyLayout(layer, id, owners, tileIndex) {
        const arena = get(id);
        layer.layer.data.forEach((row, y) => row.forEach((tile, x) => {
            if (arena.rows[y][x] === '#') {
                tile.index = tileIndex(owners[y * row.length + x]);
                tile.setCollision(true, true, true, true);
            } else {
                tile.index = -1;
                tile.resetCollision();
            }
        }));
        layer.map.calculateFaces(layer.index);
        layer.dirty = true;
        return arena.id;
    }

    function preview(canvas, id) {
        const arena = get(id);
        const unit = 8;
        canvas.width = 27 * unit;
        canvas.height = 15 * unit;
        const ctx = canvas.getContext('2d');
        const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
        sky.addColorStop(0, '#151242');
        sky.addColorStop(1, '#413472');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        arena.rows.forEach((row, y) => {
            for (let x = 0; x < row.length; x++) {
                if (row[x] === '.') continue;
                const edge = x < 2 || x > 24 || y === 0 || y >= 13;
                ctx.fillStyle = edge ? '#665ba3' : arena.accent;
                ctx.fillRect(x * unit, y * unit, unit, unit - 1);
                ctx.fillStyle = edge ? '#9389c7' : '#ffffff91';
                ctx.fillRect(x * unit, y * unit, unit, 2);
            }
        });
        arena.spawns.forEach(({ x, y }, index) => {
            const left = Math.round((x + 24) / 62 * unit) - 3;
            const top = Math.round((y + 30) / 62 * unit) - 3;
            ctx.fillStyle = ['#12dcf9', '#ffce39', '#63ec79', '#ff61be'][index];
            ctx.fillRect(left, top, 6, 6);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(left + 1, top + 1, 4, 2);
        });
    }

    return { list, get, ground, applyLayout, preview };
})();

if (typeof module !== 'undefined') module.exports = Arenas;
