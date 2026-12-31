# Tile Rush · MoveOrDie.io

Touch tiles to claim them. Own the most when time runs out to win. Play solo, invite friends or race up to three computer opponents. The game uses Phaser 2, Express and Socket.IO.

## Play with friends

1. Open [Tile Rush](https://moveordieio.vercel.app/) to create a lobby. The host has a crown and can add bots. Leave one open slot per friend.
2. Click the six-character **Code** to copy it or choose **Copy link** to share a direct invite. The invite omits your debugging and lag settings.
3. Friends can open that link or choose **Join by code** in their own lobby. Codes ignore case. A full lobby or a typo leaves the current seat intact. To leave, select **Create a new lobby** in the join dialog or use the round menu.
4. Open **Chat** or press **T** to type, **Enter** to send and **Esc** to close. During a match the clock keeps running. Chat is shared with everyone in the lobby, including late arrivals. The server keeps up to 40 messages in memory and clears them when the last person leaves. Messages are limited to 200 characters and five per five seconds per connection.

## How to play

1. Open **Tutorial** from the lobby to try moving, jumping and touching six different tiles. Practice stays in your browser. You can return to the lobby anytime, and a host starting a round brings everyone into the game.
2. Click your name to edit it. Each player or bot uses one of four slots. Multiple players can share the same Wi-Fi.
3. The host can add or remove bots, choose a 30-, 60- or 90-second timer, toggle **Weapons** and press **Start round**. The three-second countdown gives everyone time to get ready.
4. Use **←** and **→** to run. Hold **↑** for a higher jump, push away from a wall to kick off it and press **↓** to fall faster. Touch screens have on-screen controls.
5. The last player to touch a tile owns it, including walls and platform undersides. Each tile in your color is worth one point. Stealing a tile subtracts a point from the previous owner. Step away and touch it again to take it back.
6. The highest score wins. Tied players share the same rank. The host can choose **Rematch** or **Lobby**. During play, **Esc** opens the menu without pausing the clock.

## Freeze guns

Weapons start off. When enabled, the first freeze gun appears two seconds into a round. A new gun appears on a random platform every 6–10 seconds, replacing any unclaimed pickup.

Run through a floating gun to collect it. Face left or right and press **Space** or tap **Fire**. You get one shot per pickup. The beam stops at the first solid tile or opponent. A hit freezes that player for two seconds, preventing movement, firing and tile captures. Bots can collect and use guns too.

## Run locally

Tested with Node.js 22. From the repository root, run

```sh
npm install
npm start
```

Open [the game](http://127.0.0.1:8080/) in a browser. Keep the host window visible when playing against bots.

The Node server serves both the game and Socket.IO. A static file server alone cannot run multiplayer. Set `HOST=127.0.0.1` to listen only on loopback or set `PORT` to change the default port of 8080.

## Test multiplayer lag

1. Open [a normal window](http://127.0.0.1:8080/) and [a second window with simulated delay](http://127.0.0.1:8080/?debug&lag=100&jitter=30) side by side. In the second window, select **Join by code** and enter the first window’s code.
2. Start a round from the host window. In the first window, run briefly, release the key and watch the second window. Repeat with a jump and a direction change. The other player should settle at the same spot in both windows. Compare tile colors and scores after the movement stops.
3. Open the invite link in a third window to check that a late joiner sees the current positions and board. The board resets when the last player leaves.

| Query option | Effect |
| --- | --- |
| `?room=ABC234` | Joins an existing lobby using its code. Opening the base URL creates another lobby. |
| `?debug` | Opens the network inspector with live traffic, player state, FPS, transport and round-trip time. |
| `?lag=100&jitter=30` | Adds 70–130 ms of artificial delay to incoming movement in this window, preserving message order. Local controls, tile messages and the RTT measurement are unaffected. |
| `?physics` | Shows Phaser's local physics overlay. |
| `?livereload` | Connects to the optional local LiveReload server started with `npm run livereload`. |

Run `npm test` for movement and multiplayer regression tests. The integration test starts its own server on a temporary loopback port.

## Network inspector

Press **D** to toggle the inspector in any game window, or [open it directly](http://127.0.0.1:8080/?debug). **P** pauses and resumes capture while the game continues. Closing or pausing the inspector stops its snapshot requests.

To follow a jump across the network, open two windows and select the jumping player's color in both inspectors. Filter the event stream to **Movement**. Watch **Out** in the jumping player's window and **In** in the other. Pause after landing and click a row to see its JSON. Match the same move by its `t` value, measured on the sending browser's clock.

| What to look at | How to read it |
| --- | --- |
| Client and Server | Click either column heading to inspect its JSON. The client shows displayed positions, local input, physics and remote movement buffers. The server keeps the roster, positions, timestamps, individual scores, tile colors, weapon state, round phase and deadline. It forwards velocity and direction without storing them. |
| Highlighted differences | The inspector requests a server sample roughly three times per second. The displayed client state changes between samples. Temporary differences are expected during motion. Check whether they persist after stopping. |
| Game traffic | The 15-second chart shows incoming messages above the line and outgoing below. Rates cover the last complete second. Sizes measure JSON payload bytes before Socket.IO framing or compression. |
| Weapons | View lobby settings, pickups, fire requests and hit results. The server resolves shots against the last accepted positions and sends the frozen player's position and thaw time. |
| Event stream | The newest 300 events are kept locally. Filter by direction or event, click to inspect or copy a payload, or download the filtered events as JSON. Times are UTC. Select **Inspector** to see snapshot traffic, which is excluded from game rates. |

Incoming events are logged before any simulated delay. Use the remote player's buffer and displayed position to see what has actually reached the game. An export may include lobby codes, connection IDs and game state. Chat messages stay out of snapshots and diagnostic exports.

## How multiplayer works

- [public/app.js](public/app.js) loads the map, handles connections and checks contacts. The client predicts tile color on contact. The server resolves captures in arrival order and sends both updated scores on a steal.
- [public/player.js](public/player.js) applies keyboard input and Arcade Physics to the local player. Each remote player has a sprite driven by received positions.
- [public/bot.js](public/bot.js) targets neutral and rival tiles and steers using the same four movement inputs. The host browser runs the bots. If the host leaves, another human takes over. Backgrounding the host tab can slow the bots.
- [public/movement.js](public/movement.js) sends position and velocity about 20 times per second while moving, plus changes in direction and the final stop. Receivers buffer 50 ms to smooth uneven arrivals and predict at most 50 ms beyond the newest position during a stall.
- [public/inspector.js](public/inspector.js) captures game events and compares browser state with snapshots returned to the requesting player.
- [match.js](match.js) owns the lobby, round clock, per-player scoring and frozen results. [server.js](server.js) maintains a Match and a timer per code. It limits gameplay broadcasts and chat to the socket’s current room. New arrivals can join mid-round. Departures free the slot and release its tiles. When the last human leaves, the room resets and its empty code expires after 60 seconds.
- [public/art.js](public/art.js) draws the pixel art and sprite sheets. [public/ui.js](public/ui.js) handles the lobby, tutorial, scoreboard and results. The locally bundled Outfit font uses the [SIL Open Font License](public/assets/fonts/OFL.txt).

## Vercel deployment

[Play on Vercel](https://moveordieio.vercel.app/) or [open the live inspector](https://moveordieio.vercel.app/?debug). The Vercel project tracks `master` for production. Push a branch for a preview deployment and open the resulting lobby invite in a second window to check multiplayer.

Vercel serves `public/` as static files. [vercel.json](vercel.json) routes both the exact `/socket.io/` WebSocket handshake and the client script to [api/game.js](api/game.js), which exports the same Node HTTP server used locally. The client connects directly over WebSocket. Reload existing windows when the movement protocol changes.

Each lobby lives in memory on one function instance. [Vercel can route connections to separate instances](https://vercel.com/docs/functions/websockets), and connections can close at the configured 300-second limit. Socket.IO reconnects using the same code. A different instance may report that it cannot find the lobby. Retry the invite while the host is connected. Supporting a single persistent room across instances would require shared storage and message delivery. Clients report their own movement and tile contacts.

To investigate lag, compare both players' FPS and RTT in the live inspector without simulated delay. If FPS is stable and RTT spikes, check the network path and server load.
