const Arenas = require('./public/maps');
const Teams = require('./public/teams');
const Powerups = require('./public/powerups');
const colors = ['blue', 'yellow', 'green', 'pink'];

// Cache shared, immutable terrain outside each lobby's saved game state.
const terrain = new Map(Arenas.list.map(({ id }) => {
    const ground = Arenas.ground(id);
    const drops = [];
    ground.forEach((tile, index) => {
        const x = index % 27;
        if (tile && x >= 2 && x < 25 && ground[index - 27] === 0) {
            drops.push({ x: (x + .5) * 62, y: Math.floor(index / 27) * 62 - 30 });
        }
    });
    return [id, { ground, drops }];
}));
const durations = [30, 60, 90];

class Match {
    constructor() {
        this.players = {};
        this.tiles = {};
        this.phase = 'lobby';
        this.duration = 60;
        this.map = 'classic';
        this.mode = 'ffa';
        this.deadline = 0;
        this.round = 0;
        this.host = null;
        this.results = [];
        this.nextBot = 1;
        this.weapons = false;
        this.pickup = null;
        this.nextDrop = 0;
        this.lastDrop = null;
    }

    join(id, botSlot) {
        const bot = botSlot !== undefined;
        const slot = colors.findIndex((_, i) => (!bot || i === botSlot) &&
            !Object.values(this.players).some(p => p.slot === i));
        if (slot < 0) return false;
        this.players[id] = {
            id, slot, bot, color: colors[slot], ...Arenas.get(this.map).spawns[slot], t: -1, score: 0,
            name: bot ? ['Bolt', 'Sunny', 'Dash', 'Pixel'][slot] : 'Player ' + (slot + 1)
        };
        Powerups.reset(this.players[id]);
        if (!this.host) this.host = id;
        Teams.assign(this.players, this.mode, this.host, this.phase !== 'lobby');
        return true;
    }

    leave(id) {
        // Vacating a slot must not pass its captured tiles to a new player.
        const player = this.players[id];
        for (const index in this.tiles) {
            if (this.tiles[index] === player.color) delete this.tiles[index];
        }
        delete this.players[id];
        if (this.host === id) {
            this.host = Object.keys(this.players).find(key => !this.players[key].bot) || null;
            for (const p of Object.values(this.players)) if (p.bot) p.t = -1;
        }
        if (!this.host) Object.assign(this, new Match());
        else Teams.assign(this.players, this.mode, this.host, this.phase !== 'lobby');
    }

    changeBot(id, slot) {
        if (id !== this.host || this.phase !== 'lobby' || !Number.isInteger(slot)) return false;
        const occupant = Object.values(this.players).find(p => p.slot === slot);
        if (!occupant) return this.join('cpu-' + this.nextBot++, slot);
        if (!occupant.bot) return false;
        this.leave(occupant.id);
        return true;
    }

    // The current human host runs Phaser for the bots. A handoff can
    // change the clock origin, so their movement timestamps are reset.
    actor(id, data) {
        if (!data || !data.bot) return id;
        if (id === this.host && typeof data.bot === 'string' && this.players[data.bot]?.bot) return data.bot;
        return null;
    }

    rename(id, name) {
        if (typeof name !== 'string' || this.phase !== 'lobby') return false;
        name = name.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim();
        if (!name || Array.from(name).length > 12 || name === this.players[id].name) return false;
        this.players[id].name = name;
        return true;
    }

    configure(id, seconds) {
        if (id !== this.host || this.phase !== 'lobby' || !durations.includes(seconds)) return false;
        this.duration = seconds;
        return true;
    }

    setMap(id, map) {
        if (id !== this.host || this.phase !== 'lobby' || !terrain.has(map)) return false;
        this.map = map;
        for (const p of Object.values(this.players)) Object.assign(p, Arenas.get(map).spawns[p.slot]);
        return true;
    }

    setMode(id, mode) {
        if (id !== this.host || this.phase !== 'lobby' || !Teams.list.some(item => item.id === mode)) return false;
        this.mode = mode;
        Teams.assign(this.players, mode, this.host);
        return true;
    }

    setWeapons(id, enabled) {
        if (id !== this.host || this.phase !== 'lobby' || typeof enabled !== 'boolean') return false;
        this.weapons = enabled;
        return true;
    }

    clearWeapons() {
        this.nextDrop = 0;
        this.pickup = null;
        this.lastDrop = null;
        for (const p of Object.values(this.players)) Powerups.reset(p);
    }

    resetBoard() {
        this.clearWeapons();
        Teams.assign(this.players, this.mode, this.host);
        this.tiles = {};
        this.results = [];
        for (const p of Object.values(this.players)) {
            Object.assign(p, Arenas.get(this.map).spawns[p.slot], { t: -1, score: 0 });
        }
    }

    start(id, now) {
        if (id !== this.host || !['lobby', 'results'].includes(this.phase)) return false;
        this.resetBoard();
        this.round++;
        this.phase = 'countdown';
        this.deadline = now + 3000;
        return true;
    }

    lobby(id) {
        if (id !== this.host || this.phase === 'lobby') return false;
        this.resetBoard();
        this.phase = 'lobby';
        this.deadline = 0;
        return true;
    }

    advance(now) {
        if (!this.deadline || now < this.deadline) return false;
        if (this.phase === 'countdown') {
            this.phase = 'playing';
            this.deadline = now + this.duration * 1000;
            if (this.weapons) this.nextDrop = now + 2000;
        } else {
            this.clearWeapons();
            this.phase = 'results';
            this.deadline = 0;
            // Freeze the finish order even if a player leaves the results screen.
            this.results = Object.values(this.players)
                .map(({ id, name, color, score, team }) => ({ id, name, color, score, team }))
                .sort((a, b) => b.score - a.score);
        }
        return true;
    }

    active(round, now) {
        return this.phase === 'playing' && this.round === round && now < this.deadline;
    }

    drop(now) {
        if (!this.nextDrop || now < this.nextDrop || !this.active(this.round, now)) return;
        const spots = terrain.get(this.map).drops.filter(spot =>
            spot.x !== this.pickup?.x || spot.y !== this.pickup?.y);
        this.lastDrop = Powerups.roll(this.lastDrop);
        this.pickup = { ...spots[Math.floor(Math.random() * spots.length)], kind: this.lastDrop };
        this.nextDrop = now + 6000 + Math.floor(Math.random() * 4001);
        // A player may already be standing on the spawn point.
        for (const id in this.players) {
            const pickup = this.collect(id, now);
            if (pickup) return pickup;
        }
        return { round: this.round, pickup: this.pickup };
    }

    collect(id, now) {
        const p = this.players[id];
        if (!this.pickup || !p || !this.active(this.round, now)) return;
        if (Math.abs(p.x + 24 - this.pickup.x) > 44 || Math.abs(p.y + 30 - this.pickup.y) > 46) return;
        const { kind } = this.pickup;
        const gear = Powerups.collect(p, kind, now);
        if (!gear) return;
        this.pickup = null;
        return { round: this.round, collected: id, kind, gear, pickup: null };
    }

    fire(id, data, now) {
        if (!this.weapons || !this.active(data?.round, now)) return;
        const actor = this.actor(id, data);
        const shot = Powerups.fire(this.players[actor], data.direction, this.players,
            terrain.get(this.map).ground, now,
            index => this.paint(id, { bot: data.bot, round: this.round, index }, now));
        if (shot) return { round: this.round, ...shot };
    }

    paint(id, data, now) {
        id = this.actor(id, data);
        if (!id || !data || !this.active(data.round, now)) return;
        const index = data.index;
        const player = this.players[id];
        if (!player || player.frozenUntil > now || !Number.isInteger(index) || terrain.get(this.map).ground[index] !== 1) return;
        // Serialize captures in server arrival order. Send both scores together
        // so a steal never counts for two players on the scoreboard.
        const owner = this.tiles[index];
        if (owner === player.color) return;
        this.tiles[index] = player.color;
        player.score++;
        const change = { round: this.round, color: player.color, index, id, score: player.score };
        if (owner) {
            const previous = Object.values(this.players).find(p => p.color === owner);
            previous.score--;
            change.previous = { id: previous.id, score: previous.score };
        }
        return change;
    }

    move(id, state, now) {
        id = this.actor(id, state);
        const p = this.players[id];
        if (!p || !state || p.frozenUntil > now || !this.active(state.round, now) ||
            ![state.x, state.y, state.vx, state.vy, state.t].every(Number.isFinite) ||
            state.x < 0 || state.x > 27 * 62 ||
            state.y < 0 || state.y > 15 * 62 ||
            Math.abs(state.vx) > 2000 || Math.abs(state.vy) > 2000 ||
            ![-1, 0, 1].includes(state.direction) || state.t <= p.t) return;

        const { x, y, t, vx, vy, direction, round } = state;
        Object.assign(p, { x, y, t });
        return { id, state: { x, y, t, vx, vy, direction, round } };
    }

    snapshot(now) {
        return { ...this, now };
    }
}

module.exports = Match;
