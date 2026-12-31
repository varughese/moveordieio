// Original 20 × 14 pixel equipment sprites. Cache the halos and overlays once
// and attach them to the existing player sprites, without adding physics bodies.
const GearArt = (() => {
    const ink = '#100d32';
    const sprites = {
        goo: [
            '.....@@@@@.........',
            '....@whhhbs@.......',
            '...@whhbbbms@..@@@.',
            '...@hhbbbmmss@@@hm@',
            '...@bbhbbmmmsww@hb@',
            '..@@mmmmmmsssbb@bm@',
            '.@hhhdddddddhhh@mm@',
            '.@bbbbmmmmsssss@ms@',
            '..@dddddddd@...@@b.',
            '...@mmm@..@......m.',
            '...@hs@@@@.........',
            '..@bms@..........h.',
            '..@ms@.............',
            '...................'
        ],
        burst: [
            '..............w....',
            '............xhwxx..',
            '..........@@.wwx...',
            '........@@ss@..x...',
            '.......@mmmm@......',
            '......@dddddd@.....',
            '.....@hbbbbmmms@...',
            '....@hhbbbbmmmm@...',
            '....@wbwwbwbmms@...',
            '....@bbhwxwhbms@...',
            '....@mbbwhmbmss@...',
            '.....@mmmbbsss@....',
            '......@ssssss@.....',
            '.......@@@@@@......'
        ],
        speed: [
            '........@@@........',
            '.......@whh@.......',
            '...wwh@hhbb@.......',
            '....hh@bbmm@.......',
            '.....b@hmmbb@......',
            '..xxxx@hbbbbb@.....',
            '......@bbmhwbb@@...',
            '.hhhh@bbmbbhbbbhs..',
            '.....@bmmmbbhhbbb@.',
            '...@mmsddmmmbbmmm@.',
            '...@wwwwwwwwwwwww@.',
            '...@dddssssssssss@.',
            '....@@@@@@@@@@@@@..',
            '...................'
        ],
        shield: [
            '.........@@........',
            '.......@@ww@@......',
            '.....@@wwhhbb@@....',
            '...@@whhbbbbmmm@@..',
            '...@wbbsswhssmmm@..',
            '...@hbssshwssmsm@..',
            '...@hbswhwwhwsms@..',
            '....@bsswhwhssm@...',
            '....@mbsswhssms@...',
            '.....@mbswwsms@....',
            '......@mbssms@.....',
            '.......@mbms@......',
            '........@ms@.......',
            '.........@@........'
        ]
    };
    const colors = {
        goo: ['#efffa1', '#9ef732', '#44c630', '#127441'],
        burst: ['#ffe2eb', '#ff63ae', '#da2272', '#831a63'],
        speed: ['#fff799', '#ffc638', '#f67719', '#ae2e18'],
        shield: ['#f1dfff', '#bf87ff', '#8556ec', '#4534ad']
    };

    function surface(width, height) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        return ctx;
    }

    const images = {};
    function draw(kind) {
        const ctx = surface(60, 42);
        ctx.scale(3, 3);
        const [h, b, m, s] = colors[kind];
        const palette = { h, b, m, s, '@': ink, d: '#41377d', x: '#ffad32', w: '#ffffff' };
        sprites[kind].forEach((row, y) => {
            for (let x = 0; x < row.length; x++) {
                if (row[x] === '.') continue;
                ctx.fillStyle = palette[row[x]];
                ctx.fillRect(x, y, 1, 1);
            }
        });
        return ctx.canvas;
    }

    function icon(kind) {
        const ctx = surface(60, 42);
        ctx.drawImage(images[kind], 0, 0);
        return ctx.canvas;
    }

    function drop(kind) {
        const ctx = surface(96, 96);
        const color = Powerups.items[kind].color;
        const halo = ctx.createRadialGradient(48, 48, 8, 48, 48, 48);
        halo.addColorStop(0, '#ffffff');
        halo.addColorStop(.55, color + 'ad');
        halo.addColorStop(1, color + '00');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, 96, 96);
        ctx.fillStyle = '#ffffff';
        for (const [x, y] of [[22, 24], [68, 16], [74, 68]]) {
            ctx.fillRect(x - 6, y - 1, 15, 3);
            ctx.fillRect(x, y - 7, 3, 15);
        }
        ctx.drawImage(images[kind], 18, 27);
        return ctx.canvas;
    }

    function bubble() {
        const ctx = surface(90, 96);
        ctx.scale(3, 3);
        for (let y = 0; y < 32; y++) {
            const right = Math.min(15, Math.round(15 * Math.sqrt(1 - ((y - 15.5) / 16) ** 2)));
            const x = 15 - right;
            const edge = y < 2 || y > 29 ? right : y < 6 || y > 25 ? 3 : 1;
            ctx.fillStyle = '#a88bff30';
            ctx.fillRect(x, y, right * 2, 1);
            ctx.fillStyle = y < 14 ? '#dbc5ff' : '#aa79ff';
            ctx.fillRect(x, y, edge, 1);
            ctx.fillRect(30 - x - edge, y, edge, 1);
        }
        ctx.fillStyle = '#fff';
        ctx.fillRect(5, 5, 5, 1);
        ctx.fillRect(7, 3, 1, 5);
        ctx.fillRect(25, 21, 3, 1);
        ctx.fillRect(26, 20, 1, 3);
        return ctx.canvas;
    }

    function slime() {
        const ctx = surface(48, 30);
        ctx.scale(3, 3);
        for (const [x, y, width, height] of [[2, 3, 12, 2], [4, 2, 8, 2], [3, 4, 2, 5], [8, 4, 2, 2], [12, 4, 2, 4]]) {
            ctx.fillStyle = '#177a34';
            ctx.fillRect(x, y + 1, width, height);
            ctx.fillStyle = '#9dff1e';
            ctx.fillRect(x, y, width, height);
        }
        ctx.fillStyle = '#f2ffab';
        ctx.fillRect(5, 2, 4, 1);
        return ctx.canvas;
    }

    function jets() {
        const ctx = surface(72, 24);
        ctx.scale(3, 3);
        for (const [x, y, width] of [[1, 4, 4], [7, 4, 14], [10, 1, 10], [13, 7, 5]]) {
            ctx.fillStyle = '#ff7721';
            ctx.fillRect(x, y, width, 1);
            ctx.fillStyle = '#fff392';
            ctx.fillRect(x + width - 3, y - 1, 4, 1);
        }
        return ctx.canvas;
    }

    function load(game) {
        images.freeze = game.cache.getImage('freeze-gun');
        for (const kind of Object.keys(sprites)) {
            images[kind] = draw(kind);
            game.cache.addImage('gear-' + kind, null, images[kind]);
            game.cache.addImage('drop-' + kind, null, drop(kind));
        }
        game.cache.addImage('bubble', null, bubble());
        game.cache.addImage('slime', null, slime());
        game.cache.addImage('jets', null, jets());
    }

    function pickup(sprite, kind = 'freeze') {
        const key = kind === 'freeze' ? 'pickup' : 'drop-' + kind;
        if (sprite.key !== key) sprite.loadTexture(key);
    }

    function update(game, player, now) {
        const { sprite, facing, frozen, data } = player;
        const held = data.weapon || 'freeze';
        if (data.armed && !player.gun) {
            player.gun = sprite.addChild(game.make.sprite(0, 39, 'freeze-gun'));
            player.gun.anchor.set(.5);
        }
        if (player.gun) {
            const key = held === 'freeze' ? 'freeze-gun' : 'gear-' + held;
            if (player.gun.key !== key) player.gun.loadTexture(key);
            player.gun.visible = data.armed && !frozen;
            player.gun.x = 24 + facing * 22;
            player.gun.scale.set(.68 * facing, .68);
        }

        function effect(key, until, x, y) {
            if (until > now && !player[key]) player[key] = sprite.addChild(game.make.sprite(x, y, key));
            const overlay = player[key];
            if (overlay) {
                overlay.visible = !frozen && until > now;
                overlay.alpha = until - now > 700 ? 1 : .7 + .3 * Math.cos(now / 70);
            }
        }
        effect('bubble', data.shieldUntil, -21, -18);
        effect('slime', data.slowUntil, 0, 0);
        effect('jets', data.speedUntil, 0, 36);
        if (player.jets?.visible) {
            player.jets.visible = !(data.slowUntil > now);
            player.jets.anchor.x = 1;
            player.jets.x = 24 - 5 * facing;
            player.jets.scale.x = facing * (player.direction ? .95 : .48) * (1 + .14 * Math.sin(now / 40));
        }
    }

    function shot(game, event) {
        const { beam: { x, y, endX }, kind = 'freeze' } = event;
        const color = parseInt(Powerups.items[kind].color.slice(1), 16);
        const pulse = game.add.graphics(endX, y);
        const burst = kind === 'burst';
        if (burst) {
            const radius = Powerups.burstRadius;
            pulse.lineStyle(8, color, .92);
            pulse.drawCircle(0, 0, radius * 2);
            for (let i = 0; i < 24; i++) {
                const angle = i * Math.PI / 12;
                const r = radius * (.6 + i % 4 / 10);
                pulse.lineStyle(9, i % 3 ? color : 0xffffff, .96);
                pulse.moveTo(Math.cos(angle) * (r - 24), Math.sin(angle) * (r - 24));
                pulse.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
            }
            pulse.scale.set(.15);
            game.add.tween(pulse.scale).to({ x: 1, y: 1 }, 310, Phaser.Easing.Quadratic.Out, true);
        } else {
            const paint = event.blocked ? 0xc39aff : color;
            for (const [width, shade, alpha] of [[23, color, .4], [12, color, .9], [5, 0xffffff, 1]]) {
                pulse.lineStyle(width, shade, alpha);
                pulse.moveTo(x - endX, 0);
                pulse.lineTo(0, 0);
            }
            for (let i = 0; i < 8; i++) {
                const angle = i * Math.PI / 4;
                pulse.lineStyle(6, i % 2 ? paint : 0xffffff);
                pulse.moveTo(0, 0);
                pulse.lineTo(29 * Math.cos(angle), 29 * Math.sin(angle));
            }
            if (event.blocked) {
                pulse.lineStyle(5, paint, 1);
                pulse.drawCircle(0, 0, 96);
            }
        }
        game.add.tween(pulse).to({ alpha: 0 }, burst ? 440 : 270, Phaser.Easing.Linear.None, true)
            .onComplete.addOnce(() => pulse.destroy());
    }

    return { load, icon, pickup, update, shot };
})();
