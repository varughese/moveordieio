// Native WebSocket transport. A player is identified by a per-tab resume
// token, never a socket ID. Only swap rooms once the new seat is confirmed.
class GameConnection {
    constructor(code) {
        this.handlers = new Map();
        this.connected = false;
        this.attempt = 0;
        this.code = code;
        this.connect(code);
        window.addEventListener('online', () => {
            if (!this.connected && !this.pending && this.retry) this.connect(this.code);
        });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && this.connected) this.ping();
        });
    }

    on(event, callback) {
        if (!this.handlers.has(event)) this.handlers.set(event, []);
        this.handlers.get(event).push(callback);
    }

    dispatch(event, data) {
        for (const callback of this.handlers.get(event) || []) callback(data);
    }

    emit(event, data) {
        if (event === 'join_lobby') return this.connect(data);
        if (event === 'leave') this.leaving = true;
        if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ event, data }));
    }

    ping() {
        this.emit('ping');
        clearTimeout(this.watchdog);
        this.watchdog = setTimeout(() => this.ws?.close(), 10000);
    }

    connect(code) {
        if (this.pending) return;
        clearTimeout(this.retry);
        this.retry = null;
        const url = new URL('/ws', location.href);
        url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
        if (code !== null) url.searchParams.set('room', code);
        const ws = this.pending = new WebSocket(url);
        const timeout = setTimeout(() => ws.close(), 10000);
        let rejected = false;

        ws.onopen = () => {
            let token;
            try { token = sessionStorage.getItem('resume:' + code?.toUpperCase()); } catch {}
            ws.send(JSON.stringify({ event: 'hello', data: { token, name: this.nickname } }));
        };
        ws.onmessage = packet => {
            const { event, data } = JSON.parse(packet.data);
            if (event === 'welcome') {
                clearTimeout(timeout);
                if (this.ws) {
                    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ event: 'leave' }));
                    this.ws.close();
                }
                this.ws = ws;
                this.pending = null;
                this.id = data.id;
                this.code = data.code;
                this.connected = true;
                this.attempt = 0;
                try { sessionStorage.setItem('resume:' + this.code, data.token); } catch {}
                clearInterval(this.heartbeat);
                clearTimeout(this.watchdog);
                this.heartbeat = setInterval(() => this.ping(), 30000);
                this.dispatch('connect', { code: this.code });
                return;
            }
            if (event === 'game_full' || event === 'lobby_missing') {
                rejected = true;
                this.dispatch(event, data);
                ws.close();
                return;
            }
            if (ws !== this.ws) return;
            clearTimeout(this.watchdog);
            if (event === 'pong') return;
            if (event === 'room') {
                const me = data.players[this.id];
                this.nickname = me.name === 'Player ' + (me.slot + 1) ? undefined : me.name;
            }
            this.dispatch(event, data);
        };
        ws.onclose = event => {
            clearTimeout(timeout);
            if (ws !== this.pending && ws !== this.ws) return;
            if (this.pending === ws) this.pending = null;
            if (this.ws === ws) {
                this.ws = null;
                this.connected = false;
                clearInterval(this.heartbeat);
                clearTimeout(this.watchdog);
                this.dispatch('disconnect', { code: event.code });
            } else if (this.connected) {
                if (!rejected) this.dispatch('join_failed');
                return;
            }
            if (rejected || this.leaving || this.pending) return;
            this.dispatch('connect_error');
            const delay = Math.min(5000, 350 * 2 ** this.attempt++) + Math.random() * 300;
            this.retry = setTimeout(() => this.connect(this.code), delay);
        };
    }
}
