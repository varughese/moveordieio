const map = require('./public/assets/maps/map_01.json');
const ground = map.layers.find(layer => layer.name === 'ground').data;
const spawns = [
    { color: 'blue', x: 260, y: 100 },
    { color: 'yellow', x: 1320, y: 100 },
    { color: 'green', x: 1100, y: 650 },
    { color: 'pink', x: 525, y: 650 }
];
const durations = [30, 60, 90];

class Match {
    constructor() {
        this.players = {};
        this.tiles = {};
        this.phase = 'lobby';
        this.duration = 60;
        this.deadline = 0;
        this.round = 0;
        this.host = null;
        this.results = [];
        this.nextBot = 1;
    }

    join(id, botSlot) {
        const bot = botSlot !== undefined;
        const slot = spawns.findIndex((_, i) => (!bot || i === botSlot) &&
            !Object.values(this.players).some(p => p.slot === i));
        if (slot < 0) return false;
        this.players[id] = {
            id, slot, bot, ...spawns[slot], t: -1, score: 0,
            name: bot ? ['Bolt', 'Sunny', 'Dash', 'Pixel'][slot] : 'Player ' + (slot + 1)
        };
        if (!this.host) this.host = id;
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

    resetBoard() {
        this.tiles = {};
        this.results = [];
        for (const p of Object.values(this.players)) {
            Object.assign(p, spawns[p.slot], { t: -1, score: 0 });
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
        } else {
            this.phase = 'results';
            this.deadline = 0;
            // Freeze the finish order even if a player leaves the results screen.
            this.results = Object.values(this.players)
                .map(({ id, name, color, score }) => ({ id, name, color, score }))
                .sort((a, b) => b.score - a.score);
        }
        return true;
    }

    active(round, now) {
        return this.phase === 'playing' && this.round === round && now < this.deadline;
    }

    paint(id, data, now) {
        id = this.actor(id, data);
        if (!id || !data || !this.active(data.round, now)) return;
        const index = data.index;
        const player = this.players[id];
        if (!player || !Number.isInteger(index) || ground[index] !== 1) return;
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
        if (!p || !state || !this.active(state.round, now) ||
            ![state.x, state.y, state.vx, state.vy, state.t].every(Number.isFinite) ||
            state.x < 0 || state.x > map.width * map.tilewidth ||
            state.y < 0 || state.y > map.height * map.tileheight ||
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
