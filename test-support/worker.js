const { EventEmitter, once } = require('node:events');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { unstable_dev } = require('wrangler');

// Exercise the actual Worker and SQLite-backed Durable Object without an
// account, standing server or deployed resources. Use a fresh port per boot.
module.exports = async function setup(t) {
    const store = await mkdtemp(join(tmpdir(), 'tile-rush-worker-'));
    const clients = [];
    let worker;
    async function boot() {
        worker = await unstable_dev('cloudflare/worker.js', {
            config: 'wrangler.jsonc', port: 0, inspect: false, local: true,
            persist: true, persistTo: store, logLevel: 'error',
            experimental: { disableExperimentalWarning: true, disableDevRegistry: true, watch: false }
        });
    }
    async function stop() {
        await Promise.all(clients.splice(0).map(async ({ socket }) => {
            if (socket.readyState >= WebSocket.CLOSING) return;
            const closed = once(socket, 'close');
            socket.close();
            await closed;
        }));
        await worker?.stop();
        worker = null;
    }
    t.after(async () => {
        await stop();
        await rm(store, { recursive: true, force: true });
    });
    function connect(code, token, name, path = '/ws') {
        const url = new URL('ws://' + worker.address + ':' + worker.port + path);
        if (code) url.searchParams.set('room', code);
        const socket = new WebSocket(url);
        const messages = new EventEmitter();
        const send = (event, data) => socket.send(JSON.stringify({ event, data }));
        const next = async event => (await once(messages, event, { signal: AbortSignal.timeout(6500) }))[0];
        socket.onopen = () => send('hello', { token, name });
        socket.onmessage = e => {
            const { event, data } = JSON.parse(e.data);
            messages.emit(event, data);
        };
        const client = { socket, send, next, messages };
        clients.push(client);
        return client;
    }

    await boot();
    return { boot, stop, connect, fetch: (path, init) => worker.fetch(path, init) };
};
