# moveordieio

A four-player HTML5 platformer built with Phaser 2, Express and Socket.IO.

## Run locally

Tested with Node.js 22. From the repository root, run

```sh
npm install
npm start
```

Open [the game](http://127.0.0.1:8080/) in two visible browser windows. Each window joins as a separate player. Click a window to control its player. Use **Left** and **Right** to move, **Up** to jump and **Down** to fall faster. Holding **Up** extends a jump.

The Node server serves both the game and Socket.IO. A static file server alone cannot run multiplayer. Set `HOST=127.0.0.1` to listen only on loopback or set `PORT` to change the default port of 8080.

## Test multiplayer lag

1. Open [a normal window](http://127.0.0.1:8080/) and [a second window with simulated delay](http://127.0.0.1:8080/?debug&lag=100&jitter=30) side by side.
2. In the first window, run briefly, release the key and watch the second window. Repeat with a jump and a direction change. The other player should settle at the same spot in both windows. Compare tile colors and score after the movement stops.
3. Open [a third window](http://127.0.0.1:8080/) to check that a late joiner sees the current positions and board. The board resets when the last player leaves.

| Query option | Effect |
| --- | --- |
| `?debug` | Shows FPS, Socket.IO transport and measured round-trip time to the server once per second. |
| `?lag=100&jitter=30` | Adds 70–130 ms of artificial delay to incoming movement in this window, preserving message order. Local controls, tile messages and the RTT measurement are unaffected. |
| `?physics` | Shows Phaser's local physics overlay. |
| `?livereload` | Connects to the optional local LiveReload server started with `npm run livereload`. |

Run `npm test` for movement and multiplayer regression tests. The integration test starts its own server on a temporary loopback port.

## How multiplayer works

- [public/app.js](public/app.js) loads the map, handles connections and checks tile contacts. Entering a tile paints it locally. Continuous contact counts once.
- [public/player.js](public/player.js) applies keyboard input and Arcade Physics to the local player. Each remote player has a sprite driven by received positions.
- [public/movement.js](public/movement.js) sends position and velocity about 20 times per second while moving, plus changes in direction and the final stop. Receivers buffer 50 ms to smooth uneven arrivals and predict at most 50 ms beyond the newest position during a stall.
- [server.js](server.js) assigns the four colors, relays motion, remembers positions for new arrivals and orders tile changes. Each change of tile color increments the shared score.

## Deployment checks

Deploy the client and Node server together and reload existing windows when the movement protocol changes. Keep players on one Node process because the roster and board live in memory. Clients report their own positions and tile contacts, so the server does not enforce movement rules.

Use `?debug` on the deployed URL without simulated delay. Compare both players' FPS and RTT while the lag occurs. A low FPS points to a rendering or device issue. If FPS is stable and RTT spikes, investigate the network path and server load. If the transport stays on `polling`, check whether the host or reverse proxy forwards WebSocket upgrades for `/socket.io/`.
