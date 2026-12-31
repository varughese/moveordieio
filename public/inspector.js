// Keep gameplay rates independent of diagnostic requests and log filters.
class TrafficLog {
    constructor() {
        this.events = [];
        this.buckets = new Map();
        this.encoder = new TextEncoder();
    }

    record(flow, name, data, now) {
        const size = data === undefined ? 0 : this.encoder.encode(JSON.stringify(data)).length;
        // The game updates the live roster in place when a point arrives.
        const event = { flow, name, data: name === 'room' ? structuredClone(data) : data, size, time: new Date().toISOString() };
        this.events.unshift(event);
        if (this.events.length > 300) this.events.pop();

        if (name === 'debug_snapshot') return;
        const index = Math.floor(now / 250);
        if (!this.buckets.has(index)) {
            this.buckets.set(index, { in: 0, out: 0, inBytes: 0, outBytes: 0 });
            if (this.buckets.size > 61) this.buckets.delete(this.buckets.keys().next().value);
        }
        const bucket = this.buckets.get(index);
        bucket[flow]++;
        bucket[flow + 'Bytes'] += size;
    }

    history(now) {
        // 60 completed 250 ms intervals. The newest four cover one second.
        const first = Math.floor(now / 250) - 60;
        return Array.from({ length: 60 }, (_, i) => this.buckets.get(first + i) || {});
    }

    filter(flow, kind) {
        return this.events.filter(event => {
            if (flow !== 'all' && flow !== event.flow) return false;
            if (kind === 'game') return event.name !== 'debug_snapshot';
            if (kind === 'weapon') return ['weapon', 'weapons', 'fire'].includes(event.name);
            if (kind === 'room') return ['room', 'bot', 'rename', 'start', 'lobby', 'duration', 'game_full', 'join_lobby', 'lobby_missing', 'map', 'mode'].includes(event.name);
            return kind === 'all' || kind === event.name;
        });
    }
}

// A single rendered frame can contain several physics steps. Count those
// separately from FPS, and retain network spikes between inspector refreshes.
class Timing {
    constructor(now) {
        this.since = now;
        this.steps = 0;
        this.hz = null;
        this.probes = [];
    }

    sample(now) {
        const elapsed = now - this.since;
        if (elapsed >= 1000) {
            this.hz = Math.round(this.steps * 1000 / elapsed);
            this.steps = 0;
            this.since = now;
        }
        while (this.probes.length && this.probes[0].at <= now - 15000) this.probes.shift();
        const peak = this.probes.length ? Math.max(...this.probes.map(p => p.rtt)) : null;
        return { stepsPerSecond: this.hz, peakRttMs: peak };
    }
}

function createInspector(game, socket, options, readClientState) {
    const $ = id => document.getElementById(id);
    const log = new TrafficLog();
    let timing = new Timing(performance.now());
    const colors = { blue: '#5dc9d6', yellow: '#e0d851', green: '#87d65b', pink: '#e378dc' };
    const fields = [
        ['x', 'X (px)'], ['y', 'Y (px)'], ['vx', 'VX (px/s)'], ['vy', 'VY (px/s)'],
        ['direction', 'Direction'], ['t', 'Move t (ms)'], ['tiles', 'Room tiles'], ['score', 'Player score']
    ];
    const rows = fields.map(([key, label]) => {
        const row = $('fields').insertRow();
        row.insertCell().textContent = label;
        if (key === 't') row.title = 'Last movement timestamp on the sending browser’s clock';
        return [row.insertCell(), row.insertCell()];
    });
    const picker = $('player-select');
    const detail = $('detail');
    const payload = detail.querySelector('pre');
    const logRows = new WeakMap();
    let client, server, latest, request, interval;
    let flow = 'all';
    let enabled = false;
    let paused = false;
    let roster = '';
    let receivedAt = 0, sampledAt = 0;
    let nextRequest = 0;
    let dirty = false;

    function capture(direction, name, data) {
        if (!enabled || paused) return;
        log.record(direction, name, data, performance.now());
        dirty = true;
    }

    // Observe decoded WebSocket messages, before simulated movement delay.
    ['room', 'connect', 'disconnect', 'game_full', 'lobby_missing', 'paint', 'update_moves', 'weapon'].forEach(name => {
        socket.on(name, data => capture('in', name, data));
    });

    socket.on('debug_snapshot', data => {
        if (!enabled || paused || data.request !== request) return;
        receivedAt = performance.now();
        const rtt = Math.round(receivedAt - request);
        timing.probes.push({ at: receivedAt, rtt });
        $('rtt').textContent = rtt + ' ms';
        request = null;
        capture('in', 'debug_snapshot', data);
        const { request: echo, ...snapshot } = data;
        latest = snapshot;
    });

    function resetServer() {
        request = latest = null;
        timing.probes.length = 0;
        $('rtt').textContent = '—';
    }
    socket.on('disconnect', () => {
        if (!paused) resetServer();
    });
    socket.on('room', data => {
        if (latest && latest.code !== data.code) resetServer();
    });

    function inspect() {
        const now = performance.now();
        const connected = socket.connected;
        $('connection').classList.toggle('online', connected);
        $('connection').textContent = connected ?
            'WebSocket' : 'Offline';
        $('fps').textContent = game.time.fps || '—';
        if (now - receivedAt > 2000 && latest) resetServer();
        if (connected && now >= nextRequest && (!request || now - request > 2000)) {
            nextRequest = now + 250;
            request = now;
            capture('out', 'debug_snapshot', request);
            socket.emit('debug_snapshot', request);
        }
        server = latest;
        client = readClientState();
        client.timing = timing.sample(now);
        $('timing').textContent = 'Physics ' + (client.timing.stepsPerSecond ?? '—') +
            ' Hz · Peak RTT ' + (client.timing.peakRttMs ?? '—') + ' ms (15 s)';
        sampledAt = now;
        renderState();
        renderTraffic(now);
        if (dirty) renderLog();
    }

    function number(value) {
        return Number.isFinite(value) ? String(Math.round(value * 10) / 10) : '—';
    }

    function renderState() {
        const ids = Object.keys(client.players);
        const names = ids.map(id => id + ':' + client.players[id].name).join(',');
        if (roster !== names) {
            roster = names;
            const selected = picker.value;
            picker.replaceChildren();
            ids.forEach(id => {
                const p = client.players[id];
                const label = p.name + (p.local ? ' (you)' : p.bot ? ' (CPU)' : '');
                picker.add(new Option(label, id));
            });
            picker.value = ids.includes(selected) ? selected : ids.find(id => client.players[id].local);
        }
        const p = client.players[picker.value];
        $('no-player').hidden = !!p;
        $('comparison').hidden = $('picker').hidden = !p;
        if (!p) return;
        $('picker').querySelector('i').style.color = colors[p.color];
        const stored = server && server.players[p.id];
        $('server-json').disabled = !server;
        fields.forEach(([key], i) => {
            const [a, b] = rows[i];
            const relay = ['vx', 'vy', 'direction'].includes(key);
            let local = p[key];
            let remote = stored && stored[key];
            if (key === 'tiles') {
                local = Object.keys(client.tiles).length;
                remote = server && Object.keys(server.tiles).length;
            }
            a.textContent = key === 'direction' ? ['Left', 'Idle', 'Right'][local + 1] : number(local);
            b.textContent = relay ? 'Relay only' : number(remote);
            b.className = relay ? 'relay' : (Number.isFinite(remote) && a.textContent !== b.textContent ? 'diff' : '');
        });

        $('local-info').hidden = !p.input;
        $('remote-info').hidden = !!p.input;
        if (p.input) {
            $('local-info').querySelector('span').textContent = p.bot ? 'CPU input' : 'Local input';
            Object.keys(p.input).forEach(key => $(key).classList.toggle('pressed', p.input[key]));
        } else {
            const count = p.buffer.length;
            $('remote-info').textContent = 'Remote buffer · ' + count + (count === 1 ? ' sample' : ' samples') +
                ' · ' + SNAPSHOT_MS + ' ms delay';
        }
        const age = Math.max(0, Math.round(sampledAt - receivedAt));
        const sample = server ? 'Server sample age ' + age + ' ms. ' : 'Waiting for a server sample. ';
        $('explanation').textContent = client.phase === 'tutorial' ? 'Tutorial play is local. The server still sees the lobby.' : sample + (p.input ?
            'Your browser runs physics. The server saves the last position and forwards velocity and direction.' :
            'This browser smooths received positions. Velocity comes from the latest buffered move.');
    }

    function bytes(n) {
        return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
    }

    function renderTraffic(now) {
        const history = log.history(now);
        const peak = Math.max(5, ...history.map(b => Math.max(b.in || 0, b.out || 0)));
        for (const dir of ['in', 'out']) {
            const sum = key => history.slice(-4).reduce((total, b) => total + (b[key] || 0), 0);
            $(dir + '-rate').textContent = sum(dir);
            $(dir + '-size').textContent = bytes(sum(dir + 'Bytes')) + '/s';
            const scale = (dir === 'in' ? -46 : 46) / peak;
            $(dir + '-bars').setAttribute('d', history.map((b, i) =>
                b[dir] ? 'M' + (10 * i + 5) + ' 50v' + b[dir] * scale : '').join(''));
        }
    }

    const notes = {
        connect: 'The Worker confirmed this player’s seat and lobby.',
        disconnect: 'The browser reported this WebSocket close code. A disconnected seat is reserved for 15 seconds.',
        update_moves: 'The server keeps x, y and the sender’s timestamp t. It relays vx, vy and direction to other players without storing them.',
        paint: 'Last touch wins. A capture gives the new owner one point. On a steal, previous includes the former owner’s updated score.',
        room: 'The server shares players, scores, tile colors and the round deadline on lobby changes and round transitions.',
        start: 'The host requests a countdown.',
        lobby: 'The host returns everyone to the lobby.',
        bot: 'The host toggles a computer player in the selected slot.',
        weapons: 'The host toggles equipment drops for the lobby.',
        mode: 'The host selects the team rules.',
        map: 'The host selects an arena.',
        fire: 'The client sends a direction. The server checks ammunition and traces the shot.',
        weapon: 'The server places and awards pickups. A hit includes a position and a thaw time on the server clock.',
        duration: 'The host selects the round length in seconds.',
        rename: 'The player updates their display name.',
        game_full: 'All four player slots are occupied.',
        join_lobby: 'The server checks the code and reserves an open slot before switching lobbies.',
        lobby_missing: 'No lobby was found with this game code.',
        debug_snapshot: 'The inspector sends a local timestamp. The server echoes it with the stored game state to measure round-trip time.'
    };

    function summary({ name, data, flow }) {
        if (name === 'connect') return 'Lobby ' + data.code;
        if (name === 'disconnect') return 'Close code ' + data.code;
        if (name === 'update_moves') {
            const p = data.state || data;
            const sender = client.players[data.id || p.bot];
            return (sender ? sender.color + '  ' : '') + 'x ' + number(p.x) + '   y ' + number(p.y) +
                '   vx ' + number(p.vx) + '   vy ' + number(p.vy);
        }
        if (name === 'paint') return flow === 'out' ? 'tile ' + data.index :
            'tile ' + data.index + '   ' + data.color + '   score ' + data.score;
        if (name === 'fire') return data.direction < 0 ? 'Fire left' : 'Fire right';
        if (name === 'weapon') {
            const gear = Powerups.items[data.kind || data.pickup?.kind]?.name || 'Gear';
            if (data.beam) return gear + (data.blocked ? ' blocked' : data.beam.hit ? ' hit' : ' fired');
            return gear + (data.collected ? ' collected' : ' dropped');
        }
        if (name === 'room' || (name === 'debug_snapshot' && flow === 'in')) {
            return data.code + ' · ' + data.phase + ' · ' + Object.values(data.players).map(p => p.name + ' ' + p.score).join(', ');
        }
        return String(data ?? '—');
    }

    function eventRow(event) {
        if (logRows.has(event)) return logRows.get(event);
        const row = document.createElement('button');
        row.className = 'event';
        const time = event.time.slice(11, 23);
        const inwards = event.flow === 'in';
        [time, inwards ? '↓ IN' : '↑ OUT', event.name, summary(event), bytes(event.size), '›'].forEach(text => {
            const cell = document.createElement('span');
            cell.textContent = text;
            row.appendChild(cell);
        });
        row.children[1].className = event.flow;
        row.onclick = () => showJSON((inwards ? '↓ In · ' : '↑ Out · ') + event.name,
            time + ' UTC · ' + bytes(event.size) + ' JSON. ' + notes[event.name], event.data);
        logRows.set(event, row);
        return row;
    }

    function renderLog(reset) {
        dirty = false;
        const list = $('log');
        const filtered = log.filter(flow, $('kind').value);
        $('export').disabled = !filtered.length;
        if (reset) list.replaceChildren();
        const added = document.createDocumentFragment();
        for (const event of filtered) {
            const row = eventRow(event);
            if (row === list.firstChild) break;
            added.appendChild(row);
        }
        list.prepend(added);
        while (list.childElementCount > filtered.length) list.lastChild.remove();
        if (reset) list.scrollTop = 0;
    }

    function showJSON(title, note, data) {
        $('detail-title').textContent = title;
        $('detail-note').textContent = note;
        $('copy').textContent = 'Copy JSON';
        payload.textContent = JSON.stringify(data ?? null, null, 2);
        detail.showModal();
        payload.scrollTop = 0;
    }

    $('client-json').onclick = () => showJSON('Client state',
        'Displayed positions, local physics, held keys, buffered moves and this browser’s board at the last refresh.', client);
    $('server-json').onclick = () => showJSON('Server state',
        'Latest roster, scores, round phase, deadline and tile colors. Each t is measured in its sender’s clock.', server);
    $('dismiss').onclick = () => detail.close();
    $('copy').onclick = async () => {
        try {
            await navigator.clipboard.writeText(payload.textContent);
            $('copy').textContent = 'Copied';
        } catch {
            window.getSelection().selectAllChildren(payload);
            $('copy').textContent = 'Text selected';
        }
    };
    picker.onchange = renderState;
    $('kind').onchange = () => renderLog(true);
    $('directions').onclick = event => {
        if (!event.target.dataset.flow) return;
        flow = event.target.dataset.flow;
        for (const button of $('directions').children) button.setAttribute('aria-pressed', button === event.target);
        renderLog(true);
    };
    $('clear').onclick = () => {
        log.events.length = 0;
        renderLog(true);
    };
    $('export').onclick = () => {
        const link = document.createElement('a');
        const json = JSON.stringify(log.filter(flow, $('kind').value), null, 2);
        link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        link.download = 'game-events.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };

    function setMode(open, freeze = false) {
        if (enabled !== open) {
            document.body.classList.toggle('inspecting', open);
            game.scale.refresh();
        }
        enabled = open;
        paused = freeze;
        game.time.advancedTiming = enabled && !paused;
        clearInterval(interval);
        $('pause').setAttribute('aria-pressed', paused);
        $('pause').querySelector('span').textContent = paused ? 'Resume' : 'Pause';
        $('pause').querySelector('path').setAttribute('d', paused ? 'M6 4l9 6-9 6z' : 'M7 5v10M13 5v10');
        $('pause').title = paused ? 'Resume capture (P)' : 'Pause capture while the game continues (P)';
        if (paused) {
            if (dirty) renderLog();
        } else {
            resetServer();
            if (enabled) {
                timing = new Timing(performance.now());
                inspect();
                interval = setInterval(inspect, 100);
            }
        }
    }
    $('pause').onclick = () => setMode(true, !paused);
    $('close').onclick = () => setMode(false);
    window.addEventListener('keydown', event => {
        if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || detail.open || $('game-dialog').open) return;
        if (event.code === 'KeyD') setMode(!enabled);
        if (event.code === 'KeyP' && enabled) setMode(true, !paused);
    });
    $('simulation').hidden = !options.lag;
    $('simulation').textContent = 'Sim +' + options.lag + ' ± ' + options.jitter + ' ms';
    if (options.open) setMode(true);
    return {
        step: () => timing.steps++,
        outgoing: (name, data) => capture('out', name, data)
    };
}

if (typeof module !== 'undefined') {
    module.exports = TrafficLog;
    module.exports.Timing = Timing;
}
