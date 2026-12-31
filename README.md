# Tile Rush · MoveOrDie.io

Touch tiles to claim them. Own the most when time runs out to win. Play solo, invite friends or race up to three computer opponents. The game uses Phaser 2, native WebSockets and Cloudflare Durable Objects.

## Play with friends

1. Open [Tile Rush](https://games.matv.fun/tiles/) to create a lobby. The host has a crown and can add bots. Leave one open slot per friend.
2. Click the six-character **Code** to copy it or choose **Copy link** to share a direct invite. The invite omits your debugging and lag settings.
3. Friends can open that link or choose **Join by code** in their own lobby. Codes ignore case. A full lobby or a typo leaves the current seat intact. To leave, select **Create a new lobby** in the join dialog or use the round menu.
4. Open **Chat** or press **T** to type, **Enter** to send and **Esc** to close. During a match the clock keeps running. Chat is shared with everyone in the lobby, including late arrivals. The server keeps up to 40 messages per lobby and clears them when the last person leaves. Messages are limited to 200 characters and five per five seconds per connection.

## How to play

1. Open **Tutorial** from the lobby to try moving, jumping and touching six different tiles. Practice stays in your browser. You can return to the lobby anytime, and a host starting a round brings everyone into the game.
2. Click your name to edit it. Each player or bot uses one of four slots. Multiple players can share the same Wi-Fi.
3. New lobbies default to 30-second rounds. The host can switch to 60 or 90 seconds, add or remove bots, select a map and mode, toggle **Weapons** and press **Start round**. The three-second countdown gives everyone time to get ready.
4. Use **←** and **→** to run. Hold **↑** for a higher jump, push away from a wall to kick off it and press **↓** to fall faster. On iPhone, touch anywhere on the left half to place the joystick. Drag sideways to run or down to fall faster. Hold **Jump** with your right thumb for a higher jump. Lift your left thumb to release the stick.
5. The last player to touch a tile owns it, including walls and platform undersides. Each tile in your color is worth one point. Stealing a tile subtracts a point from the previous owner. Step away and touch it again to take it back.
6. The highest score wins. Tied players share the same rank. The host can choose **Rematch** or **Lobby**. During play, **Esc** opens the menu without pausing the clock.

## Arenas and teams

Select **Map** to preview Classic, Crown Peaks, Switchback, Orbit or Wind Chimes. **Surprise me** picks a different arena. The tutorial always uses Classic and restores the selected map on exit.

| Mode | How to win |
| --- | --- |
| Free for all | Each player competes for the most tiles. |
| Duos | Sky and Sun alternate occupied seats, including bots. Score more tiles as a team. |
| One vs all | The host plays solo against the combined score of everyone else. |

Each runner keeps their color and individual score. Taking a teammate’s tile moves one point between teammates without changing the total. Shots pass through teammates.

## Weapons and power-ups

The host can turn **Weapons** on in the lobby. The first item appears two seconds into a round. A different item drops on a random platform every 6–10 seconds and replaces any unclaimed pickup. Bots also collect and use items.

Run through an item to collect it. Carry one weapon at a time. Press **Space** or tap **Shoot** to use it once. On touch screens, **Shoot** appears near **Jump** while you have a weapon. Guns fire horizontally and stop at the first wall or opponent. Boots and shields activate on contact, even if you already have a weapon.

| Item | Effect |
| --- | --- |
| Freeze gun | Stops a rival from moving, firing or scoring for two seconds. |
| Goo gun | Halves a rival’s running speed for three seconds. |
| Paint bomb | Claims up to eight nearby exposed tiles. |
| Turbo boots | Clear goo and increase running speed by 40% for six seconds. |
| Shield | Clears goo and blocks freeze and goo shots for seven seconds. |

## Run locally

Tested with Node.js 22. From the repository root, run

```sh
npm ci
npm start
```

Open [the game](http://127.0.0.1:8080/) in a browser. Keep the host window visible when playing against bots.

Wrangler runs the Worker, static assets and SQLite-backed lobbies locally. Local games are isolated from production. To change the port, use `npm start -- --port 8787`.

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

Run `npm test` for gameplay and multiplayer regression tests. The integration tests start local Workers on temporary ports with separate storage. They cover room isolation, WebSocket delivery, score transfers, chat and resuming a match after a runtime restart.

## Network inspector

Press **D** to toggle the inspector in any game window, or [open it directly](http://127.0.0.1:8080/?debug). **P** pauses and resumes capture while the game continues. Closing or pausing the inspector stops its snapshot requests.

To follow a jump across the network, open two windows and select the jumping player's color in both inspectors. Filter the event stream to **Movement**. Watch **Out** in the jumping player's window and **In** in the other. Pause after landing and click a row to see its JSON. Match the same move by its `t` value, measured on the sending browser's clock.

| What to look at | How to read it |
| --- | --- |
| FPS and physics | FPS counts rendered frames. Physics counts simulation steps per second and targets 60 Hz. A 30 FPS screen can still run two steps per frame. Phaser catches up by at most three steps per frame, so sustained rates below 20 FPS can still slow local movement. |
| RTT and peak RTT | RTT is the last inspector round trip. Peak RTT is the slowest sampled round trip over the last 15 seconds. Short spikes between samples can go undetected. Compare these numbers with FPS and physics during a slowdown. |
| Client and Server | Click either column heading to inspect its JSON. The client shows displayed positions, local input, physics and remote movement buffers. The server keeps the roster, positions, timestamps, individual scores, tile colors, weapon state, round phase and deadline. It forwards velocity and direction without storing them. |
| Highlighted differences | The inspector requests a server sample roughly three times per second. The displayed client state changes between samples. Temporary differences are expected during motion. Check whether they persist after stopping. |
| Game traffic | The 15-second chart shows incoming messages above the line and outgoing below. Rates cover the last complete second. Sizes measure JSON payload bytes before the event envelope, WebSocket framing or compression. |
| Weapons | View lobby settings, pickups, fire requests and hit results. The server resolves shots against the last accepted positions and broadcasts hit results, effect deadlines and paint transfers. |
| Event stream | The newest 300 events are kept locally. Filter by direction or event, click to inspect or copy a payload, or download the filtered events as JSON. Times are UTC. Select **Inspector** to see snapshot traffic, which is excluded from game rates. |

Incoming events are logged before any simulated delay. Use the remote player's buffer and displayed position to see what has actually reached the game. An export may include lobby codes, connection IDs and game state. Chat messages stay out of snapshots and diagnostic exports.

## How multiplayer works

- [public/app.js](public/app.js) loads the map, handles connections and checks contacts. The client predicts tile color on contact. The server resolves captures in arrival order and sends both updated scores on a steal.
- [public/player.js](public/player.js) applies keyboard input and Arcade Physics to the local player. Each remote player has a sprite driven by received positions.
- [public/bot.js](public/bot.js) targets neutral and rival tiles and steers using the same four movement inputs. The host browser runs the bots. If the host leaves, another human takes over. Backgrounding the host tab can slow the bots.
- [public/movement.js](public/movement.js) sends position and velocity about 20 times per second while moving, plus changes in direction and the final stop. Receivers buffer 50 ms to smooth uneven arrivals and predict at most 50 ms beyond the newest position during a stall.
- [public/inspector.js](public/inspector.js) captures game events and compares browser state with snapshots returned to the requesting player.
- [match.js](match.js) owns the roster, timer, tile ownership, scores, power-ups and results. The browser reports its own movement and tile contacts. Shared modules define [map geometry](public/maps.js), [team assignments and standings](public/teams.js) and [equipment effects](public/powerups.js).
- [cloudflare/worker.js](cloudflare/worker.js) routes `/ws` to a new lobby or `/ws?room=CODE` to the Durable Object for an existing code. Each object handles only its own players, chat and game. Alarms drive the timer, drops and expiry. Roster changes, chat, pickups and shots are saved immediately. The server broadcasts movement and paint immediately and saves them about once per second, so an abrupt runtime failure can lose the last second of those updates.
- [public/transport.js](public/transport.js) connects with a native WebSocket. A private resume token in the tab’s session storage restores a disconnected seat for 15 seconds. Explicitly leaving frees the seat and its tiles immediately. When the host leaves, another human takes over. When the last human leaves, the match and chat reset. The empty code expires 60 seconds later.
- [public/art.js](public/art.js) draws the pixel art and sprite sheets. [public/ui.js](public/ui.js) handles the lobby, tutorial, scoreboard and results. The locally bundled Outfit font uses the [SIL Open Font License](public/assets/fonts/OFL.txt).

## How a bot chooses a move

Each [bot](public/bot.js) uses a greedy heuristic. It scores exposed platform tops, walls and ceiling tiles and heads for the highest-scoring target. It skips tiles the team already owns, tiles it is still touching and targets on cooldown.

```text
score = 90 if stealing from a rival, otherwise 0
      - horizontal distance in pixels
      - 1.3 × vertical distance in pixels
      - 1200 if the climb is over 190 pixels
      - 250 for a wall or ceiling
      + a random value from 0 to just under 85
```

The bot can use a lower platform as a waypoint and steers around overhangs before jumping. It estimates its stopping distance from its velocity so it knows when to release the movement key. It tries a tile for 2.3 seconds and then avoids it for four seconds if stuck. An eligible pickup gets priority for 3.1 seconds.

When armed, the bot checks its aim every 240 ms. It looks for a clear horizontal shot at an unfrozen, unshielded rival or at least two nearby tiles its team could gain with a paint bomb. The server resolves the shot and applies the same scoring rules as for humans.

## Cloudflare deployment

Cloudflare Workers Builds watches `master` in `varughese/moveordieio`. Each push to that branch runs `npm test` before `npx wrangler deploy`. Preview builds are disabled.

[coolmatgames](https://games.matv.fun/) links to [Tile Rush](https://games.matv.fun/tiles/) and [Crate Rush](https://crate-rush.matvarughese3.workers.dev/). The Worker serves the homepage from [public/coolmatgames.html](public/coolmatgames.html).

Tile Rush uses relative asset and WebSocket URLs under `/tiles/`. Add `?debug` for the [live inspector](https://games.matv.fun/tiles/?debug). The [workers.dev address](https://moveordieio.matvarughese3.workers.dev/) still serves the game at its root and shares the same lobbies. Locally, use `/coolmatgames` for the index and `/tiles/` for the game.

[wrangler.jsonc](wrangler.jsonc) routes `games.matv.fun/*` to the Worker and binds `LOBBIES` to the SQLite-backed `GameLobby` class. Keep the proxied `games` AAAA record pointing to the reserved address `100::`. The Worker handles these requests without contacting an origin server. Keep existing migration tags when adding future migrations.

To deploy manually from a clean checkout, use Node.js 22 and run

```sh
npm ci
npm test
npx wrangler login
npm run deploy
```

The previous Vercel address forwards to the game through its last deployment. The Vercel project is disconnected from GitHub. Old in-memory games cannot transfer. Reload the game and share a fresh code after the migration.

To investigate lag, compare both players' FPS and RTT in the live inspector without simulated delay. If FPS is stable and RTT spikes, check the network path and server load.

## Adding another game

1. Deploy the new game as a separate Worker. It can live in its own repository. For a game called Snake, serve its entry point at `/snake/` and keep asset and socket URLs relative to that directory.
2. In the new Worker's Wrangler configuration, add [routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) for `games.matv.fun/snake` and `games.matv.fun/snake/*` in the `matv.fun` zone. Redirect the bare path to the trailing-slash URL. Use the trailing-slash form for invites with query strings.
3. Add a link to `/snake/` in [public/coolmatgames.html](public/coolmatgames.html). Check the homepage, both games and an invite before sharing.
