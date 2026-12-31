// Build the pixel art once. The same sprite frames are used in the lobby,
// match and results so the palette of each runner is consistent throughout.
const Art = (() => {
    const palettes = {
        blue: ['#63fcff', '#12dcf9', '#1587e6', '#22419b'],
        yellow: ['#fff799', '#ffce39', '#fb861c', '#bd451e'],
        green: ['#c4ff89', '#63ec79', '#16b981', '#11717e'],
        pink: ['#ffaeef', '#ff61be', '#e6338c', '#882069'],
        stone: ['#abaee4', '#777ab5', '#515383', '#30305b']
    };
    const colors = ['blue', 'yellow', 'green', 'pink'];
    const ink = '#120f35';

    function surface(width, height) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        return ctx;
    }

    function boxes(ctx) {
        return (color, x, y, w, h) => {
            ctx.fillStyle = color;
            ctx.fillRect(x, y, w, h);
        };
    }

    // Four running frames per direction, with the neutral pose in frame 4.
    function runner(color) {
        const ctx = surface(48 * 9, 60);
        const box = boxes(ctx);
        const [shine, base, mid, shade] = palettes[color];
        for (let frame = 0; frame < 9; frame++) {
            ctx.save();
            ctx.translate(48 * frame, 0);
            ctx.scale(3, 3);
            if (frame < 4) { ctx.translate(16, 0); ctx.scale(-1, 1); }
            const moving = frame !== 4;
            const step = moving ? frame % 4 : 0;
            const lean = moving ? 1 : 0;
            const stride = [0, 2, 0, -1][step];
            const bob = step % 2;
            // Boots and suit.
            for (const x of [3 - stride, 8 + stride]) {
                box(ink, x, 16, 5, 4);
                box(mid, x + 1, 17, 3, 2);
                box(shine, x + 2, 18, 2, 1);
            }
            ctx.translate(0, -bob);
            box(ink, 3, 11, 10, 7);
            box(shade, 4, 13, 8, 4);
            box(base, 5, 14, 6, 2);
            box(shine, 8, 14, 2, 2);
            box(ink, 1, 13 - bob, 4, 4);
            box(base, 2, 14 - bob, 2, 2);
            box(ink, 11, 13 + bob, 4, 4);
            box(mid, 12, 14 + bob, 2, 2);
            // Helmet with two pointed ears and a recessed visor.
            box(ink, 1, 1, 3, 6);
            box(ink, 12, 1, 3, 6);
            box(ink, 2, 2, 3, 2);
            box(ink, 11, 2, 3, 2);
            box(ink, 2, 3, 12, 11);
            box(ink, 0, 5, 16, 7);
            box(ink, 1, 4, 14, 9);
            box(base, 2, 2, 1, 4);
            box(base, 13, 2, 1, 4);
            box(mid, 2, 5, 12, 7);
            box(mid, 1, 6, 14, 5);
            box(base, 2, 4, 12, 7);
            box(shine, 3, 4, 9, 1);
            box(shine, 2, 5, 3, 1);
            box(shade, 3, 12, 10, 1);
            box(ink, 3 + lean, 7, 10, 5);
            box(ink, 2 + lean, 8, 12, 3);
            box('#322f63', 4 + lean, 7, 8, 1);
            box('#fffdf2', 5 + lean, 8, 2, 3);
            box('#fffdf2', 10 + lean, 8, 2, 3);
            box(shine, 5 + lean, 10, 2, 1);
            box(shine, 10 + lean, 10, 2, 1);
            ctx.restore();
        }
        return ctx.canvas;
    }

    const sheets = Object.fromEntries(colors.map(color => [color, runner(color)]));
    function portrait(color) {
        const ctx = surface(48, 60);
        ctx.drawImage(sheets[color], -192, 0);
        return ctx.canvas;
    }

    function drawTile(ctx, color) {
        const box = boxes(ctx);
        const [shine, base, mid, shade] = palettes[color];
        box(ink, 0, 0, 62, 62);
        box(shade, 3, 3, 56, 55);
        box(mid, 3, 3, 56, 49);
        box(base, 4, 4, 52, 41);
        box(shine, 4, 4, 52, 5);
        box(shine, 4, 9, 4, 20);
        box('#ffffff42', 9, 9, 15, 4);
        box('#ffffff30', 9, 13, 7, 4);
        box('#100e4126', 45, 40, 11, 5);
        box('#100e4126', 51, 35, 5, 5);
        box(shade, 6, 54, 50, 5);
    }

    // Tiled uses index 1 for neutral stone, followed by one tile per player.
    const tileColors = ['stone', ...colors];
    const tileIndex = (color = 'stone') => tileColors.indexOf(color) + 1;

    function freezeGun() {
        const ctx = surface(60, 42);
        ctx.scale(3, 3);
        const box = boxes(ctx);
        box(ink, 0, 3, 19, 6);
        box(ink, 3, 1, 9, 7);
        box(ink, 15, 2, 5, 8);
        box(ink, 3, 8, 5, 6);
        box('#7182ef', 4, 9, 3, 4);
        box('#1681de', 1, 4, 15, 4);
        box('#62efff', 4, 2, 7, 6);
        box('#fff', 5, 2, 5, 1);
        box('#353a98', 5, 4, 5, 3);
        box('#fff', 7, 4, 1, 3);
        box('#fff', 6, 5, 3, 1);
        box('#fff', 12, 4, 4, 2);
        box('#24cbff', 16, 3, 3, 6);
        box('#fff', 17, 3, 2, 3);
        return ctx.canvas;
    }

    function ice() {
        const ctx = surface(60, 72);
        const box = boxes(ctx);
        box('#42b5ffee', 0, 5, 60, 63);
        box('#42b5ffee', 5, 0, 50, 72);
        ctx.clearRect(4, 5, 52, 60);
        box('#64efff87', 4, 5, 52, 60);
        box('#ceffff', 5, 0, 50, 5);
        box('#ceffff', 1, 5, 4, 48);
        box('#fff', 8, 9, 13, 4);
        box('#fff', 8, 12, 4, 7);
        box('#dcffff', 46, 51, 5, 10);
        box('#dcffff', 39, 57, 9, 4);
        return ctx.canvas;
    }

    function pickup(gun) {
        const ctx = surface(96, 96);
        const halo = ctx.createRadialGradient(48, 48, 10, 48, 48, 48);
        halo.addColorStop(0, '#caffff');
        halo.addColorStop(.54, '#4be8ff94');
        halo.addColorStop(1, '#299bff00');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, 96, 96);
        const box = boxes(ctx);
        for (const [x, y] of [[20, 24], [68, 16], [74, 65]]) {
            box('#ecffff', x - 6, y - 1, 15, 3);
            box('#ecffff', x, y - 7, 3, 15);
        }
        ctx.drawImage(gun, 18, 27);
        return ctx.canvas;
    }

    function load(game) {
        const tiles = surface(620, 310);
        tileColors.forEach((color, i) => {
            tiles.setTransform(1, 0, 0, 1, i * 62, 0);
            drawTile(tiles, color);
        });
        for (const color of colors) {
            game.cache.addSpriteSheet(color, null, sheets[color], 48, 60, 9);
        }
        game.cache.addImage('tiles', null, tiles.canvas);
        const gun = freezeGun();
        game.cache.addImage('freeze-gun', null, gun);
        game.cache.addImage('pickup', null, pickup(gun));
        game.cache.addImage('ice', null, ice());
    }

    // Chunky outlined lettering with a stepped bevel and offset extrusion.
    function title(canvas) {
        const letters = {
            T: [127,127,28,28,28,28,28,28,28], I: [7,7,7,7,7,7,7,7,7],
            L: [56,56,56,56,56,56,56,63,63], E: [127,127,112,126,126,112,112,127,127],
            R: [126,127,119,119,126,124,126,119,119], U: [119,119,119,119,119,119,119,127,62],
            S: [63,127,112,126,127,7,7,127,126], H: [119,119,119,127,127,119,119,119,119]
        };
        canvas.width = 570;
        canvas.height = 124;
        const ctx = canvas.getContext('2d');
        const box = boxes(ctx);
        ctx.translate(12, 6);
        function word(offset, border, fill) {
            let x = 0;
            for (const [i, letter] of [...'TILERUSH'].entries()) {
                if (i === 4) x += 22;
                const width = letter === 'I' ? 3 : letter === 'L' ? 6 : 7;
                const bevel = i < 4 ? ['#fff', '#fffbf3', '#cfedff', '#8fbff2'] :
                    ['#fff9a5', '#ffe851', '#ffbe2e', '#ff8e25'];
                letters[letter].forEach((bits, row) => {
                    for (let column = 0; column < width; column++) {
                        if (bits & (1 << (width - column - 1))) {
                            const color = bevel[row === 0 ? 0 : row < 5 ? 1 : row < 8 ? 2 : 3];
                            box(fill || color, x + column * 9 - border, offset + row * 10 - border,
                                9 + 2 * border, 10 + 2 * border);
                        }
                    }
                });
                x += (width + 1) * 9;
            }
        }
        word(17, 6, ink);
        word(9, 6, ink);
        word(0, 6, ink);
        word(12, 1, '#7232ab');
        word(6, 1, '#37306f');
        word(0, 0);
    }

    // A repeatable low-resolution skyline, drawn once for both the lobby
    // and the arena. No textures need to be uploaded on each animation frame.
    function skyline(canvas) {
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d');
        const box = boxes(ctx);
        let seed = 417;
        function rand(n) {
            seed = (seed * 16807) % 2147483647;
            return Math.floor(seed / 2147483647 * n);
        }
        const sky = ctx.createLinearGradient(0, 0, 0, 305);
        ['#171455', '#3531a1', '#7352db', '#df80c9', '#ffb180', '#ffdb8f'].forEach((v,i) => sky.addColorStop(i/5, v));
        box(sky, 0, 0, 640, 360);
        for (let i = 0; i < 135; i++) {
            const x = rand(640), y = rand(163);
            box('#fff9fb96', x, y, 1, 1);
            if (i % 9 === 0) {
                box('#fffbe799', x-2, y, 5, 1);
                box('#fffefa', x, y-2, 1, 5);
            }
        }
        const glow = ctx.createRadialGradient(548, 185, 25, 548, 185, 140);
        glow.addColorStop(0, '#ffb984bb');
        glow.addColorStop(1, '#ffa28a00');
        box(glow, 398, 35, 300, 300);
        for (let y = -33; y <= 33; y++) {
            const w = Math.round(Math.sqrt(33*33-y*y));
            if (y < 1 || y % 5 > Math.floor(y / 11)) box('#fff4ad', 548-w, 185+y, 2*w, 1);
        }
        // Side-lit, tiered banks of pixel clouds.
        for (const [x, y, w, h] of [[6,100,117,31],[550,85,120,16],[138,124,74,7],
            [450,108,75,8],[39,163,199,31],[646,139,145,28],[302,203,204,9],[590,211,196,14]]) {
            for (let i = 0; i < w; i += 2) {
                const t = i / w;
                const wave = Math.sin(t*Math.PI) * (.6 + .17*Math.cos(t*18) + .13*Math.sin(t*30) + .06*Math.cos(t*68));
                const top = y - Math.round(h*wave);
                const start = x - Math.round(w/2) + i;
                box(y < 130 ? '#a485f0' : '#ffc6cb', start, top, 2, y-top+2);
                box(y < 130 ? '#6854cd' : '#e595d6', start, top+2, 2, y-top);
                box(y < 130 ? '#5947bb' : '#cb7ece', start, top+3, 2, Math.max(0,y-top-1));
            }
            box('#ffcced80',x-w/2-12,y+4,w*.65,1);
            box('#ffcced80',x+w/5,y+7,w*.4,1);
        }
        function city(base, h, color, edge, windows) {
            for (let x = -5; x < 640;) {
                const w = 8 + rand(24);
                const top = base - rand(h) - Math.floor(Math.abs(x - 310) * .12);
                box(color,x,top,w,360-top);
                box(edge,x,top,2,360-top);
                box(edge,x,top,w,1);
                if (rand(2)) box(color,x+3,top-4,w-6,5);
                if (rand(3) === 1) {
                    box(color,x+5,top-16,1,16);
                    box('#ffb0ca',x+5,top-17,1,2);
                }
                for (let i=x+4; i<x+w-2; i+=5) {
                    for (let j=top+4; j<350; j+=6) {
                        if (rand(5) === 0) box(windows[rand(windows.length)],i,j,2,3);
                    }
                }
                x += w + rand(3);
            }
        }
        city(285, 43, '#8850af', '#b265ba', ['#f5aacc','#b370d0']);
        city(335, 82, '#463488', '#624294', ['#f18fba','#795ebd','#aa77dc']);
        city(370, 82, '#1c1b4e', '#352972', ['#875dd8','#544ebe','#ed69ae','#58c8ff']);
        const dusk = ctx.createLinearGradient(0, 240, 0, 360);
        dusk.addColorStop(0, '#100c3a00');
        dusk.addColorStop(1, '#0e0d32e6');
        box(dusk, 0, 240, 640, 120);
    }

    return { colors, tileColors, tileIndex, palettes, portrait, load, title, skyline };
})();
