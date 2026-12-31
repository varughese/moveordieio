// Shared by server hit detection and the bot's line-of-sight check.
const FreezeGun = {
    duration: 2000,
    trace(origin, direction, players, solid) {
        const x = origin.x + 24;
        const y = origin.y + 30;
        const row = Math.floor(y / 62);
        let col = Math.floor(x / 62);
        while (col >= 0 && col < 27 && !solid(col, row)) col += direction;
        let endX = (direction > 0 ? col : col + 1) * 62;
        let hit;
        for (const p of players) {
            if (p.id === origin.id || y < p.y || y > p.y + 60) continue;
            const distance = (p.x + 24 - x) * direction;
            if (distance < 0 || distance >= (endX - x) * direction) continue;
            endX = p.x + 24;
            hit = p.id;
        }
        return { x, y, endX, hit };
    }
};

if (typeof module !== 'undefined') module.exports = FreezeGun;
