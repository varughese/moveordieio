// Plan on the exposed faces of the actual map, then steer with the same
// four buttons as a human. Never teleport the bot or set its score directly.
class Bot {
    constructor(layer, contacts) {
        this.contacts = contacts;
        this.keys = { left: {}, right: {}, up: {}, down: {} };
        this.targets = [];
        const rows = layer.layer.data;
        this.solid = (x, y) => rows[y]?.[x]?.index > 0;
        rows.forEach((row, y) => {
            let platform;
            row.forEach((tile, x) => {
                const center = tile.worldX + tile.width / 2;
                if (tile.index > 0 && (x === 1 || x === row.length - 2) && y > 0 && y < rows.length - 2) {
                    this.targets.push({ tile, x: center, y: tile.worldY + tile.height, face: 'wall' });
                }
                if (tile.index > 0 && y === 0 && rows[1][x].index < 1) {
                    this.targets.push({ tile, x: center, y: tile.height + 60, face: 'ceiling' });
                }
                // The decorative bricks beyond the two side walls are unreachable.
                if (!y || x < 2 || x >= row.length - 2 || tile.index < 1 || rows[y - 1][x].index > 0) {
                    platform = null;
                    return;
                }
                if (!platform) platform = { left: tile.worldX };
                platform.right = tile.worldX + tile.width;
                this.targets.push({ tile, x: center, y: tile.worldY, platform });
            });
        });
        this.jumpUntil = 0;
        this.retryAt = 0;
        this.cooldowns = new Map();
        this.nextAim = 0;
    }

    // Refresh on late joins and host changes as well as at round start.
    // Walking across a teammate's tile still follows the last-touch rule.
    setTeam(self, roster) {
        this.friendlyTiles = new Set(Object.values(roster)
            .filter(p => p.id === self.id || Powerups.allies(p, self))
            .map(p => Art.tileIndex(p.color)));
    }

    choose(x, y, now) {
        let best = -Infinity;
        let target;
        for (const node of this.targets) {
            if (this.friendlyTiles.has(node.tile.index) || this.contacts.has(node.tile) || this.cooldowns.get(node) > now) continue;
            const distance = Math.abs(node.x - x);
            const rise = y - node.y;
            // A held jump can climb three rows. Prefer nearby runs of tiles.
            const cost = distance + Math.abs(rise) * 1.3 + (rise > 190 ? 1200 : 0);
            const steal = node.tile.index > 1 ? 90 : 0;
            const score = steal - cost - (node.face ? 250 : 0) + Math.random() * 85;
            if (score > best) {
                target = node;
                best = score;
            }
        }
        this.goal = target;
        this.waypoint = null;
        this.retryAt = now + 2300;
    }

    // Use previously visited platforms as stepping stones to higher targets.
    nextPlatform(x, y) {
        let best = Infinity;
        let waypoint;
        for (const node of this.targets) {
            if (!node.platform || node.y >= y || y - node.y > 190) continue;
            const cost = Math.abs(node.x - this.goal.x) + Math.abs(node.x - x) * .5 + node.y;
            if (cost < best) {
                waypoint = node;
                best = cost;
            }
        }
        return waypoint;
    }

    aim(self, players, now, serverTime) {
        if (now < this.nextAim) return false;
        this.nextAim = now + 240;
        if (self.data.weapon === 'burst') {
            const tiles = Powerups.burstTiles(self.sprite, Arenas.ground(room.map));
            return tiles.filter(index => !this.friendlyTiles.has(Art.tileIndex(room.tiles[index]))).length >= 2;
        }
        const positions = Object.values(players).filter(p => p === self || !Powerups.allies(self.data, p.data))
            .map(p => ({ id: p.data.id, x: p.sprite.x, y: p.sprite.y }));
        const origin = positions.find(p => p.id === self.data.id);
        for (const direction of [self.facing, -self.facing]) {
            const beam = FreezeGun.trace(origin, direction, positions, this.solid);
            if (beam.hit && !players[beam.hit].frozen && players[beam.hit].data.shieldUntil <= serverTime) {
                self.facing = direction;
                return true;
            }
        }
        return false;
    }

    input(body, now, pickup) {
        const x = body.x + body.width / 2;
        const y = body.bottom;
        const floor = body.onFloor();
        if (now >= this.retryAt && this.goal) {
            // Try another route if a wall or overhang prevented the landing.
            this.cooldowns.set(this.goal, now + 4000);
            this.goal = null;
        }
        if (this.pickup !== pickup) {
            this.pickup = pickup;
            this.drop = pickup && this.targets.find(n => n.platform && n.x === pickup.x && n.y === pickup.y + 30);
            if (this.drop && (this.cooldowns.get(this.drop) || 0) <= now) {
                this.goal = this.drop;
                this.waypoint = null;
                this.retryAt = now + 3100;
            }
        }
        if (!this.goal || (this.goal !== this.drop && (this.friendlyTiles.has(this.goal.tile.index) || this.contacts.has(this.goal.tile)))) {
            this.choose(x, y, now);
        }
        if (floor && this.goal) {
            this.waypoint = y - this.goal.y > 190 ? this.nextPlatform(x, y) : null;
        }
        const goal = this.waypoint || this.goal;
        let aim = goal ? goal.x : 837;
        const rise = goal ? y - goal.y : 0;
        if (floor && goal?.face) {
            if (rise > 0 && Math.abs(x - goal.x) < 160) this.jumpUntil = now + 295;
        } else if (floor && goal) {
            const { left, right } = goal.platform;
            const under = x > left - 26 && x < right + 26;
            if (rise > 2 && under) {
                // Clear the underside of a platform before jumping up onto it.
                aim = x - left < right - x ? left - 95 : right + 95;
            } else if ((rise > 2 && Math.abs(x - goal.x) < 370) || body.blocked.left || body.blocked.right) {
                this.jumpUntil = now + 295;
            } else if (rise < -2) {
                const ledge = this.targets.find(n => n.platform && Math.abs(y - n.y) < 1 &&
                    x >= n.platform.left - 24 && x <= n.platform.right + 24);
                if (ledge && aim >= ledge.platform.left - 24 && aim <= ledge.platform.right + 24) {
                    const platform = ledge.platform;
                    aim = aim - platform.left < platform.right - aim ? platform.left - 85 : platform.right + 85;
                }
            } else if (rise === 0 && !under) {
                this.jumpUntil = now + 295;
            }
        }
        const brakes = body.velocity.x * Math.abs(body.velocity.x) / 3600;
        const dx = aim - x - brakes;
        this.keys.left.isDown = dx < -7;
        this.keys.right.isDown = dx > 7;
        this.keys.up.isDown = now < this.jumpUntil;
        this.keys.down.isDown = !floor && rise < -40 && Math.abs(x - aim) < 60;
        return this.keys;
    }
}
